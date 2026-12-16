"use strict";
// Робот «Закупка в замовленнях KeyCRM» (16.12.2026).
// Для позицій замовлень, де «Ціна закупівлі» = 0, ставить закупку (лише поле purchased_price, без прив'язки до каталогу
// і без руху залишків):
//   1) товар власного складу (є в каталозі KeyCRM за артикулом сайту або ALIAS) — закупка з каталогу;
//   2) MagBaby — закупка з кабінету MagBaby (_data/mb-stock.json);
//   3) Kiddisvit — дроп-ціна Kiddisvit (_data/kd-prices.json);
//   4) Talvi / ДоРечі дропшип — ціна на сайті ÷ 2 (правило «сайт = дроп × 2»).
// Артикул маркетплейсу (LT… з Rozetka/Kasta) переводиться в артикул сайту через rozetka.xml / kasta.xml → prom.xml.gz (спільні id пропозицій).
// MODE=dry — лише звіт у _diag/keycrm-order-cost.json; MODE=live — запис PUT /order/{id} + повторне читання для перевірки.
const fs = require("fs");
const zlib = require("zlib");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const MODE = String(process.env.MODE || "dry").trim();
const ONLY = String(process.env.ORDERS || "").split(",").map((s) => s.trim()).filter(Boolean).map(Number);
const PAGES = Number(process.env.PAGES || 3); // сторінок по 50 замовлень (нові спершу); для історії — більше
const B = "https://openapi.keycrm.app/v1";
const H = { Authorization: "Bearer " + KEY, Accept: "application/json", "Content-Type": "application/json" };
const SITE = "https://letimo.com.ua/content/export/9aec9cbbb7b577072f1ee03a1e75285a.xml";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, url, body) {
  for (let a = 0; a < 5; a++) {
    const r = await fetch(B + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429) { await sleep(4000 * (a + 1)); continue; }
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
    return { status: r.status, body: j, raw: j ? "" : t.slice(0, 300) };
  }
  return { status: 429 };
}
const ALIAS = { "TV-VUSHANKA-MOL-5458": "TALVI-02403-84674", "TV-VUSHANKA-SVSIRYI-5458": "TALVI-02403-84964", "TV-MALIUK-NEBES-80100": "TALVI-03215-96834", "TV-MALIUK-MOL-80100": "TALVI-03215-83088", "TV-MALIUK-SVROZH-80100": "TALVI-03215-102923", "TV-TOTO-VESELKY-10080": "TALVI-04924-102309", "TV-04806-SBEZH-5052": "TALVI-04796-100737" };
// Закупки, які Дмитро підтвердив попри низьке відношення до ціни (16.12.2026: вушанки Talvi — 45 грн)
const CONFIRMED = new Set(["TV-VUSHANKA-SVSIRYI-5458", "TV-VUSHANKA-MOL-5458"]);
const cdata = (s) => String(s || "").replace(/<!\[CDATA\[|\]\]>/g, "").trim();
const norm = (s) => cdata(s).toLowerCase().replace(/[«»"'`’]/g, "").replace(/\s+/g, " ").trim();
function readJSON(p, d) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (e) { return d; } }
function offersOf(xml) { const out = []; const re = /<offer id="([^"]+)"[^>]*>([\s\S]*?)<\/offer>/g; let m; while ((m = re.exec(xml))) out.push([m[1], m[2]]); return out; }
const tag = (b, t) => { const m = b.match(new RegExp("<" + t + ">([\\s\\S]*?)</" + t + ">")); return m ? cdata(m[1]) : ""; };
async function siteExport() {
  for (let a = 0; a < 3; a++) {
    try { const r = await fetch(SITE, { signal: AbortSignal.timeout(120000) }); if (r.ok) return await r.text(); } catch (e) {}
    await sleep(20000 * (a + 1));
  }
  return "";
}
(async () => {
  const out = { mode: MODE, at: new Date().toISOString(), resolved: [], unresolved: [], write: [] };
  // каталог KeyCRM
  const cat = new Map(); const catList = [];
  let page = 1, last = 1;
  do {
    const r = await call("GET", "/offers?limit=50&include=product&page=" + page);
    const j = r.body || {}; last = j.last_page || 1;
    (j.data || []).forEach((o) => { if (Number(o.purchased_price) > 0) { const e = { pp: Number(o.purchased_price), sku: o.sku, price: Number(o.price) || 0, name: norm(((o.product && o.product.name) || "") + " " + (o.sku || "")) }; cat.set(String(o.sku || ""), e); catList.push(e); } });
    page++;
  } while (page <= last);
  Object.keys(ALIAS).forEach((k) => { if (cat.has(k) && !cat.has(ALIAS[k])) cat.set(ALIAS[k], cat.get(k)); });
  // фіди: id пропозиції → артикул сайту
  const prom = zlib.gunzipSync(fs.readFileSync("prom.xml.gz")).toString("utf8");
  const idArt = new Map();
  offersOf(prom).forEach(([id, b]) => { const v = tag(b, "vendorCode"); if (v) idArt.set(id, v); });
  const mpByArt = new Map(); // LT… → [{id, name, price}]
  for (const f of ["rozetka.xml", "kasta.xml"]) {
    let x = ""; try { x = fs.readFileSync(f, "utf8"); } catch (e) { continue; }
    offersOf(x).forEach(([id, b]) => {
      const a = tag(b, "article") || tag(b, "vendorCode"); if (!a) return;
      const arr = mpByArt.get(a) || []; arr.push({ id, name: norm(tag(b, "name_ua")), price: Number(tag(b, "price")) || 0, src: f }); mpByArt.set(a, arr);
    });
  }
  // постачальники
  const mb = (readJSON("_data/mb-stock.json", {}).items) || {};
  const kd = (readJSON("_data/kd-prices.json", {}).p) || {};
  const sitePrice = new Map(); let siteLoaded = false, needSite = false;
  async function loadSite() {
    const siteXml = await siteExport(); siteLoaded = true;
    offersOf(siteXml).forEach(([id, b]) => { const v = tag(b, "vendorCode"); const p = Number(tag(b, "price")) || 0; if (v && p) sitePrice.set(v, p); });
    out.site_export = sitePrice.size;
  }
  function costByArt(a) {
    if (cat.has(a)) { const e = cat.get(a); if (e.price && e.pp < e.price * 0.2 && !CONFIRMED.has(e.sku)) return { susp: "закупка в каталозі " + e.pp + " при ціні " + e.price + " (" + e.sku + ") — перевірити" }; return { v: e.pp, why: "каталог KeyCRM (" + e.sku + ")" }; }
    if (mb[a] && Number(mb[a][2]) > 0) return { v: Math.round(Number(mb[a][2]) * 100) / 100, why: "MagBaby кабінет" };
    if (kd[a] && Number(kd[a][1]) > 0) return { v: Math.round(Number(kd[a][1]) * 100) / 100, why: "Kiddisvit дроп" };
    if (/^(TALVI-|DR-|TV-)/.test(a) && !siteLoaded) { needSite = true; return null; }
    if (/^(TALVI-|DR-|TV-)/.test(a) && sitePrice.get(a) > 0) return { v: Math.round(sitePrice.get(a) / 2), why: "сайт " + sitePrice.get(a) + " ÷ 2" };
    return null;
  }
  function byModel(it) {
    // запасний шлях: модель у лапках / код моделі взуття → товари каталогу з тією ж моделлю (і кольором, якщо вказаний); лише якщо закупка однакова
    const raw = String(it.name || "");
    const mm = raw.match(/[«"“]([^»"”]{2,40})[»"”]/) || raw.match(/\b(ABD\d{4}R|ABQ\d{4}R|KA799-4|HA828-3|FD120|I3603R-A)\b/i);
    if (!mm) return null;
    const model = norm(mm[1]);
    let c = catList.filter((e) => e.name.includes(model));
    if (!c.length) return null;
    const words = norm(raw).split(/[\s,()]+/).filter((w) => w.length > 3);
    const colour = c.filter((e) => words.some((w) => /(чорн|біл|беж|сір|рож|син|пудр|молоч|кав|корич|black|beige|pink|navy|fuchsia|camel|brown|white)/.test(w) && e.name.includes(w)));
    if (colour.length) c = colour;
    const vals = [...new Set(c.map((e) => e.pp))];
    if (vals.length === 1 && !(c[0].price && c[0].pp < c[0].price * 0.2)) return { v: vals[0], why: "каталог за назвою моделі (" + c[0].sku + ")", art: c[0].sku };
    return null;
  }
  function resolve(it) {
    let sku = String(it.sku || "").trim();
    const direct = sku && costByArt(sku);
    if (direct) return { ...direct, art: sku };
    if (!mpByArt.has(sku) && /^LT\d+-\w+$/.test(sku)) sku = sku.replace(/-\w+$/, "");
    const cand = mpByArt.get(sku) || [];
    if (!cand.length) return byModel(it);
    let pick = cand;
    const nm = norm(it.name);
    const byName = cand.filter((c) => c.name && c.name === nm);
    if (byName.length) pick = byName;
    const costs = pick.map((c) => { const a = idArt.get(c.id); const k = a && costByArt(a); return k && k.v > 0 ? { ...k, art: a, price: c.price } : null; }).filter(Boolean);
    if (!costs.length) { const susp = pick.map((c) => { const a = idArt.get(c.id); return a && costByArt(a); }).find((k) => k && k.susp); return susp || byModel(it); }
    const uniq = [...new Set(costs.map((c) => c.v))];
    if (uniq.length === 1) return costs[0];
    const pr = Number(it.price_sold || it.price) || 0;
    const byPrice = costs.filter((c) => c.price === pr);
    const vals = [...new Set(byPrice.map((c) => c.v))];
    if (vals.length === 1) return { ...byPrice[0], why: byPrice[0].why + ", розмір за ціною " + pr };
    // розмір із властивостей позиції (Kasta/Rozetka передають «Розмір»)
    const props = (it.properties || []).filter((p) => /size|розмір|зріст/i.test(p.name || "")).map((p) => norm(p.value || "")).filter((v) => /\d/.test(v));
    if (props.length) {
      const bySize = costs.filter((c) => props.some((v) => { const n = v.replace(/\s*см$/, ""); return new RegExp("(^|[^0-9])" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^0-9]|$)").test(norm(c.art + " " + ((cat.get(c.art) || {}).name || ""))); }));
      const v2 = [...new Set(bySize.map((c) => c.v))];
      if (v2.length === 1) return { ...bySize[0], why: bySize[0].why + ", розмір із замовлення " + props.join("/") };
    }
    const near = costs.map((c) => ({ c, d: Math.abs(c.price - pr) })).sort((a, b) => a.d - b.d);
    if (pr && near.length && near[0].d <= pr * 0.08) {
      const tie = near.filter((n) => n.d === near[0].d && n.c.v !== near[0].c.v);
      const second = near.find((n) => n.c.v !== near[0].c.v);
      if (!tie.length && (!second || second.d > near[0].d)) return { ...near[0].c, why: near[0].c.why + ", розмір за найближчою ціною " + near[0].c.price + "≈" + pr };
    }
    return { amb: costs.map((c) => c.art + "=" + c.v + "@" + c.price).slice(0, 6) };
  }
  // замовлення
  const orders = [];
  for (let p = 1; p <= PAGES; p++) {
    const r = await call("GET", "/order?limit=50&page=" + p + "&include=products&sort=-id");
    const j = r.body || {};
    (j.data || []).forEach((x) => { if (!ONLY.length || ONLY.includes(x.id)) orders.push(x); });
    if (p >= (j.last_page || 1)) break;
  }
  const plan = new Map(); // orderId → {upd:[...]}
  for (let pass = 0; pass < 2; pass++) {
    plan.clear(); out.resolved = []; out.unresolved = [];
    for (const x of orders) {
      const upd = [];
      for (const it of x.products || []) {
        if (Number(it.purchased_price) > 0) continue;
        const res = resolve(it);
        const pr0 = Number(it.price_sold || it.price) || 0;
        if (res && res.v > 0 && pr0 && res.v >= pr0) { out.unresolved.push({ order: x.id, sku: it.sku, name: String(it.name || "").slice(0, 60), price: pr0, susp: "закупка " + res.v + " ≥ ціни продажу (" + res.why + ") — перевірити" }); continue; }
        if (res && res.v > 0) { upd.push({ id: it.id, v: res.v }); out.resolved.push({ order: x.id, sku: it.sku, name: String(it.name || "").slice(0, 60), price: it.price_sold || it.price, cost: res.v, art: res.art, why: res.why }); }
        else out.unresolved.push({ order: x.id, sku: it.sku, name: String(it.name || "").slice(0, 60), price: it.price_sold || it.price, amb: res && res.amb, susp: res && res.susp, props: (it.properties || []).map((p) => p.name + "=" + p.value).join("; ") });
      }
      if (upd.length) plan.set(x.id, { products: x.products, upd });
    }
    if (!needSite || siteLoaded) break;
    await loadSite();
  }
  out.orders_to_update = plan.size;
  if (MODE === "live") {
    for (const [oid, pl] of plan) {
      const before = await call("GET", "/order/" + oid + "?include=products");
      const b = before.body || {};
      const m = new Map(pl.upd.map((u) => [u.id, u.v]));
      const products = (b.products || []).map((it) => ({ id: it.id, sku: it.sku, price: it.price, quantity: it.quantity, purchased_price: m.has(it.id) ? m.get(it.id) : it.purchased_price }));
      const w = await call("PUT", "/order/" + oid, { products });
      await sleep(700);
      const after = await call("GET", "/order/" + oid + "?include=products");
      const a = after.body || {};
      const okItems = (a.products || []).length === (b.products || []).length;
      const okTotal = Number(a.grand_total) === Number(b.grand_total);
      const okCost = pl.upd.every((u) => { const it = (a.products || []).find((y) => y.id === u.id); return it && Number(it.purchased_price) === Number(u.v); });
      out.write.push({ order: oid, status: w.status, okItems, okTotal, okCost, before_total: b.grand_total, after_total: a.grand_total, err: w.status >= 300 ? (w.body ? JSON.stringify(w.body).slice(0, 200) : w.raw) : "" });
      if (!okItems || !okTotal) { out.stopped = "зупинено: після запису змінились позиції або сума в замовленні " + oid; break; }
    }
  }
  const OUT = process.env.OUT || "_diag/keycrm-order-cost.json";
  fs.mkdirSync(require("path").dirname(OUT), { recursive: true });
  if (process.env.OUT) { out.resolved = out.resolved.filter((r) => plan.has(r.order)); }
  if (!process.env.OUT || plan.size) fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); // робот пише журнал лише коли щось записав
  console.log("KeyCRM закупка в замовленнях:", MODE, "знайдено", out.resolved.length, "не визначено", out.unresolved.length, "замовлень", plan.size, out.write.length ? "записано " + out.write.filter((w) => w.okCost).length + "/" + out.write.length : "", out.stopped || "");
})();
