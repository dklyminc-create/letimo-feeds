"use strict";
// 19.12.2026 (Дмитро, затверджена формула): ціна на Prom не нижче «дна» = більше з двох:
//   закупка × 2  АБО  (закупка + 100 грн чистими) / (1 − комісія Prom ≈ 10%, режим «Економ»).
// Формула — це ДНО: ціни, що вже вищі, не чіпаємо (лише піднімаємо те, що нижче).
// Не чіпаємо: ручні ціни Prom (PROM_OVERRIDES у letimo-prom-feed-v2.gs — Аполло, Діскавері, вушанка), Timi Tex (ринкові ціни — окреме рішення).
// Закупка: каталог KeyCRM (власний склад) → кабінет MagBaby → Kiddisvit дроп → Talvi/ДоРечі = ціна сайту ÷ 2.
// Результат: _data/prom-floor.json { all: {art: [дно, джерело]}, floor: лише де ціна Prom нижча }; звіт — _diag/prom-floor-report.json.
const fs = require("fs"), zlib = require("zlib"), path = require("path");
const ROOT = path.join(__dirname, "..");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const COMM = 0.10, NET = 100;
const B = "https://openapi.keycrm.app/v1";
const H = { Authorization: "Bearer " + KEY, Accept: "application/json" };
const SITE = "https://letimo.com.ua/content/export/9aec9cbbb7b577072f1ee03a1e75285a.xml";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rd = (p, d) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8")); } catch (e) { return d; } };
const cdata = (s) => String(s || "").replace(/<!\[CDATA\[|\]\]>/g, "").trim();
const tag = (b, t) => { const m = b.match(new RegExp("<" + t + ">([\\s\\S]*?)</" + t + ">")); return m ? cdata(m[1]) : ""; };
// 19.12.2026 (Дмитро): MagBaby і Kiddisvit — без ×2 (там продає сам виробник, конкурувати важко): лише мінімум 100 грн чистими після комісії.
const NO_X2 = new Set(["MagBaby", "Kiddisvit"]);
// 20.12.2026 (Дмитро, ранковий брифінг): власний склад (KeyCRM) — ціна в ринок, ×2 більше не дно; дно = закупка + 100 грн чистими після комісії.
// Для LETIMO у кампанії «Більше продажів» (_data/prom-boost.json) комісія ≈23,26%, тому дно рахуємо з нею.
let BOOST = {}; try { const b = JSON.parse(fs.readFileSync(path.join(ROOT, "_data/prom-boost.json"), "utf8")); if (b.active) BOOST = b.skus || {}; } catch (e) {}
const commOf = (a) => (BOOST[a] != null ? 0.2326 : COMM);
// 20.12.2026: «весь асортимент по ринку» — дно для всіх джерел = закупка + 100 грн чистими (без ×2); ×2 лишається базовою ціною фіду, дно лише страхує від мінусу.
const floorOf = (p, src, a) => Math.ceil((p + NET) / (1 - commOf(a)));

(async () => {
  const rep = { at: new Date().toISOString(), comm: COMM, net: NET, total: 0, bySrc: {}, raise: 0, sumUp: 0, noCost: 0, skipped: {}, examples: [], noCostEx: [] };
  // ручні ціни Prom
  const gs = fs.readFileSync(path.join(ROOT, "builder/gs/letimo-prom-feed-v2.gs"), "utf8");
  const ovBlock = (gs.match(/const PROM_OVERRIDES = \{([\s\S]*?)\};/) || [])[1] || "";
  const OV = [...ovBlock.matchAll(/'([^']+)'\s*:/g)].map((m) => m[1]);
  const isOv = (a) => OV.some((k) => a === k || a.startsWith(k + "-"));
  // KeyCRM каталог
  const cat = new Map();
  if (KEY) {
    let page = 1, last = 1;
    do {
      let j = null;
      for (let a = 0; a < 5 && !j; a++) { const r = await fetch(B + "/offers?limit=50&page=" + page, { headers: H }); if (r.status === 429) { await sleep(4000 * (a + 1)); continue; } j = await r.json(); }
      last = (j && j.last_page) || 1;
      ((j && j.data) || []).forEach((o) => { if (o.sku && Number(o.purchased_price) > 0) cat.set(String(o.sku).trim(), Number(o.purchased_price)); });
      page++;
    } while (page <= last);
  }
  rep.keycrm = cat.size;
  const mb = rd("_data/mb-stock.json", {}).items || {};
  const kd = rd("_data/kd-prices.json", {}).p || {};
  const site = new Map();
  try { const t = await (await fetch(SITE, { signal: AbortSignal.timeout(180000) })).text(); const re = /<offer\b([^>]*)>([\s\S]*?)<\/offer>/g; let m; const idm = {}; while ((m = re.exec(t))) { const v = tag(m[2], "vendorCode"), p = Number(tag(m[2], "price")); if (v && p) site.set(v, p); const id = (m[1].match(/\bid="([^"]+)"/) || [])[1]; if (id && v) idm[id] = v; } if (Object.keys(idm).length > 1000) fs.writeFileSync(path.join(ROOT, "_data/site-idmap.json"), JSON.stringify(idm)); } catch (e) { rep.siteErr = e.message; }
  rep.site = site.size;
  function cost(a) {
    if (cat.has(a)) return [cat.get(a), "KeyCRM"];
    if (mb[a] && Number(mb[a][2]) > 0) return [Number(mb[a][2]), "MagBaby"];
    if (kd[a] && Number(kd[a][1]) > 0) return [Number(kd[a][1]), "Kiddisvit"];
    if (/^(TALVI-|DR-|TV-|KO-)/.test(a) && site.get(a) > 0) return [site.get(a) / 2, "сайт÷2"];
    return null;
  }
  const prom = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "prom.xml.gz"))).toString("utf8");
  const floor = {}, all = {};
  const re = /<offer\b([^>]*)>([\s\S]*?)<\/offer>/g; let m;
  while ((m = re.exec(prom))) {
    const b = m[2], a = tag(b, "vendorCode"), price = Number(tag(b, "price")), vend = tag(b, "vendor");
    if (!a || !price) continue;
    rep.total++;
    if (isOv(a)) { rep.skipped.manual = (rep.skipped.manual || 0) + 1; continue; }
    if (/^Timi/i.test(vend) || /^4820000\d{6}$/.test(a)) { rep.skipped.timi = (rep.skipped.timi || 0) + 1; continue; }
    const c = cost(a);
    if (!c) { rep.noCost++; if (rep.noCostEx.length < 15) rep.noCostEx.push(a + " " + vend); continue; }
    const f = floorOf(c[0], c[1], a);
    all[a] = [f, c[1], Math.round(c[0] * 100) / 100];
    const s = rep.bySrc[c[1]] = rep.bySrc[c[1]] || { n: 0, up: 0 };
    s.n++;
    if (price < f) {
      s.up++; rep.raise++; rep.sumUp += f - price; floor[a] = f;
      if (rep.examples.length < 40) rep.examples.push([a, vend, c[1], Math.round(c[0]), price, f, tag(b, "name_ua").slice(0, 50)]);
    }
  }
  fs.writeFileSync(path.join(ROOT, "_data/prom-floor.json"), JSON.stringify({ at: rep.at, all, floor }));
  fs.mkdirSync(path.join(ROOT, "_diag"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "_diag/prom-floor-report.json"), JSON.stringify(rep, null, 1));
  console.log("Prom дно: товарів " + rep.total + ", підняти " + rep.raise + " (сумарно +" + Math.round(rep.sumUp) + " грн), без закупки " + rep.noCost + " " + JSON.stringify(rep.bySrc) + " пропущено " + JSON.stringify(rep.skipped));
})().catch((e) => { console.log("Prom дно: помилка — " + e.message); process.exitCode = 1; });
