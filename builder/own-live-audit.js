"use strict";
// 22.12.2026 (Дмитро: «перевір на всіх маркетплейсах, чи точно розміщені всі товари власного складу»).
// ЛИШЕ ЧИТАННЯ. Звіряє доступний залишок KeyCRM (_data/keycrm-stock.yml) з ЖИВИМИ кабінетами через API:
// Prom (products/list), Rozetka (items/search), Kasta (products/list). Епіцентр — лише по фіду (API кабінету недоступне).
// 1) товар є у KeyCRM (>0) → чи є картка, чи показується, чи в наявності, чи збігається кількість;
// 2) зворотно: у KeyCRM 0, а на маркетплейсі «в наявності» → ризик продати неіснуюче.
// Результат → _diag/own-live-audit.json + рядки OWNAUDIT у лог.
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const ROOT = path.join(__dirname, "..");
const SITE = "https://letimo.com.ua/content/export/9aec9cbbb7b577072f1ee03a1e75285a.xml";
const ALIAS = { "TV-VUSHANKA-MOL-5458": "TALVI-02403-84674", "TV-VUSHANKA-SVSIRYI-5458": "TALVI-02403-84964", "TV-MALIUK-NEBES-80100": "TALVI-03215-96834", "TV-MALIUK-MOL-80100": "TALVI-03215-83088", "TV-MALIUK-SVROZH-80100": "TALVI-03215-102923", "TV-TOTO-VESELKY-10080": "TALVI-04924-102309", "TV-04806-SBEZH-5052": "TALVI-04796-100737" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (s) => String(s == null ? "" : s).replace(/^rzid_/, "");
async function get(url, headers) {
  for (let a = 0; a < 5; a++) {
    try {
      const r = await fetch(url, { headers });
      if (r.status === 429 || r.status >= 500) { await sleep(3000 * (a + 1)); continue; }
      const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = {}; }
      return { s: r.status, j };
    } catch (e) { await sleep(3000 * (a + 1)); }
  }
  return { s: 0, j: {} };
}
function idx(t) {
  const byId = {}, byVc = {}, re = /<offer\b([^>]*)>([\s\S]*?)<\/offer>/g; let m;
  while ((m = re.exec(t))) {
    const id = strip((m[1].match(/\bid="([^"]+)"/) || [])[1]), av = (m[1].match(/available="(\w*)"/) || [])[1] || "?";
    const vc = (m[2].match(/<vendorCode>(?:<!\[CDATA\[)?\s*([^<\]\s]+)/) || [])[1];
    const q = (m[2].match(/<(?:quantity_in_stock|stock_quantity)>(\d+)/) || [])[1];
    const nm = ((m[2].match(/<name_ua>(?:<!\[CDATA\[)?([^<\]]+)/) || m[2].match(/<name>(?:<!\[CDATA\[)?([^<\]]+)/) || [])[1] || "").trim().slice(0, 80);
    if (id) byId[id] = { av, nm, vc, q }; if (vc && !byVc[vc]) byVc[vc] = { av, nm, id, q };
  }
  return { byId, byVc };
}
const drId = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9000000; return String(90000000 + h); };
async function rzToken() {
  if (process.env.ROZETKA_API_TOKEN) return process.env.ROZETKA_API_TOKEN;
  const r = await fetch("https://api-seller.rozetka.com.ua/sites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: process.env.ROZETKA_LOGIN, password: Buffer.from(process.env.ROZETKA_PASSWORD || "").toString("base64") }) });
  const j = await r.json(); return j.content && j.content.access_token;
}
(async () => {
  const y = fs.readFileSync(path.join(ROOT, "_data", "keycrm-stock.yml"), "utf8"), stock = {};
  y.replace(/<vendorCode>([^<]+)<\/vendorCode><quantity_in_stock>(-?\d+)/g, (a, k, q) => { stock[k.replace(/&amp;/g, "&")] = Number(q); return ""; });
  const site = idx(await (await fetch(SITE)).text());
  const rd = (f) => fs.readFileSync(path.join(ROOT, f));
  const F = { P: idx(zlib.gunzipSync(rd("prom.xml.gz")).toString("utf8")), R: idx(rd("rozetka.xml").toString("utf8")), K: idx(rd("kasta.xml").toString("utf8")), E: idx(rd("epicentr.xml").toString("utf8")) };
  const L = { P: {}, R: {}, K: {} }, err = {};
  // Prom
  { let last = 0, n = 0; const P = { Authorization: "Bearer " + process.env.PROM_API_TOKEN, Accept: "application/json" };
    for (let g = 0; g < 500; g++) { const r = await get("https://my.prom.ua/api/v1/products/list?limit=100" + (last ? "&last_id=" + last : ""), P);
      if (r.s !== 200) { err.P = "HTTP " + r.s; break; } const a = r.j.products || []; if (!a.length) break;
      for (const p of a) { n++; const k = strip(p.external_id || ""); const v = { st: p.status, pr: p.presence, q: p.quantity_in_stock, sku: p.sku, pid: p.id }; if (k) L.P[k] = v; if (p.sku && !L.P["sku:" + p.sku]) L.P["sku:" + p.sku] = v; }
      last = a[a.length - 1].id; if (a.length < 100) break; await sleep(200); }
    console.log("OWNAUDIT prom карток " + n); }
  // Kasta
  { let cur = null, n = 0; const seen = new Set(); const K = { Authorization: process.env.KASTA_API_TOKEN || "", Accept: "application/json" };
    for (let g = 0; g < 400; g++) { const r = await get("https://hub.kasta.ua/api/products/list" + (cur ? "?cursor=" + cur : ""), K);
      if (r.s !== 200) { err.K = "HTTP " + r.s; break; } const a = r.j.items || []; if (!a.length) break; let fresh = 0;
      for (const p of a) { if (seen.has(p.unique_sku_id)) continue; seen.add(p.unique_sku_id); fresh++; n++; L.K[strip(p.unique_sku_id)] = { st: p.status, q: p.total_stock, sq: p.supplier_stock, url: p.site_url }; }
      if (!fresh || !r.j.cursor || r.j.cursor === cur) break; cur = r.j.cursor; await sleep(200); }
    console.log("OWNAUDIT kasta карток " + n); }
  // Rozetka: goods/all — товари, що вже є на rozetka.com.ua (з url); items/search — завантаження (статус/помилка модерації)
  { const t = await rzToken(); const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" }; let pages = 1, n = 0;
    for (let pg = 1; pg <= pages && pg <= 800; pg++) { const r = await get("https://api-seller.rozetka.com.ua/goods/all?page=" + pg + "&pageSize=100&per-page=100", RH);
      if (r.s !== 200) { err.R = "goods HTTP " + r.s + " стор. " + pg; break; } const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break;
      for (const p of a) { n++; const v = { live: !!p.url, q: p.stock_quantity, mod: p.moderation_status, url: p.url || "", id: p.id };
        [p.price_offer_id, p.uploader_offer_id].forEach((k) => { k = strip(k || ""); if (k && (!L.R[k] || (!L.R[k].live && v.live))) L.R[k] = v; }); }
      await sleep(150); }
    console.log("OWNAUDIT rozetka goods/all " + n + " (стор. " + pages + ")");
    pages = 1; let m = 0; L.RU = {};
    for (let pg = 1; pg <= pages && pg <= 800; pg++) { const r = await get("https://api-seller.rozetka.com.ua/items/search?page=" + pg + "&pageSize=100&per-page=100", RH);
      if (r.s !== 200) { err.RU = "items HTTP " + r.s + " стор. " + pg; break; } const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break;
      for (const p of a) { m++; const k = strip(p.price_offer_id || ""); if (k) L.RU[k] = { up: p.upload_status_title, av: p.available, err: p.error_reason ? String(p.error_reason).slice(0, 90) : "", bl: (p.blocked_reason || []).map((b) => (typeof b === "string" ? b : JSON.stringify(b)).slice(0, 60)).join("; ") }; }
      await sleep(150); }
    console.log("OWNAUDIT rozetka items/search " + m); }
  if (Object.keys(err).length) console.log("OWNAUDIT ПОМИЛКИ " + JSON.stringify(err));

  const aliasTargets = new Set(Object.values(ALIAS));
  const ids = (X, vc) => { const s = new Set(); const si = site.byVc[vc]; if (X.byVc[vc]) s.add(X.byVc[vc].id); if (si) s.add(si.id); s.add(drId(vc)); s.add(vc); return [...s]; };
  const pick = (map, list) => { for (const i of list) if (map[i]) return [i, map[i]]; return [null, null]; };
  const rows = [], all = [], over = [], sum = { P: {}, R: {}, K: {}, E: {} }, tally = (m, k) => (m[k] = (m[k] || 0) + 1);
  Object.keys(stock).forEach((k) => {
    if (aliasTargets.has(k)) return;
    if (/^\d{6,}$/.test(k) && stock["MB-" + k] !== undefined) return;
    const q = stock[k], vc = ALIAS[k] || (/^MB-\d{6,}$/.test(k) ? k.slice(3) : k), si = site.byVc[vc];
    const nm = si ? si.nm : ((F.P.byVc[vc] || F.R.byVc[vc] || {}).nm || "");
    const r = { sku: k, q, nm, site: si ? si.av : "—" };
    // Prom
    let [pi, p] = pick(L.P, ids(F.P, vc)); if (!p) p = L.P["sku:" + vc] || null;
    r.P = !p ? "нема картки" : p.st !== "on_display" ? "прихована (" + p.st + ")" : p.pr !== "available" ? "немає в наявності" : (p.q != null && Number(p.q) !== q) ? "к-сть " + p.q : "ок";
    if (p) r.Pid = p.pid;
    // Rozetka
    const rlist = ids(F.R, vc); const [ri, rz] = pick(L.R, rlist); const [ui, ru] = pick(L.RU, rlist);
    const why = ru ? " (" + [ru.up, ru.err, ru.bl].filter(Boolean).join("; ") + ")" : "";
    r.R = !rz ? (ru ? "не на сайті" + why : "нема картки") : !rz.live ? "не на сайті" + why : (rz.q != null && Number(rz.q) === 0) ? "немає в наявності" : (rz.q != null && Number(rz.q) > q) ? "к-сть більша " + rz.q : (rz.q != null && Number(rz.q) < q) ? "к-сть менша " + rz.q : "ок";
    if (rz) r.Rurl = rz.url || "";
    // Kasta
    const [ki, ka] = pick(L.K, ids(F.K, vc));
    const kq = Number(ka ? (ka.sq != null ? ka.sq : ka.q) : 0);
    r.K = !ka ? "нема картки" : !/SitePublished/.test(String(ka.st)) || !/OnSale/.test(String(ka.st)) ? "не опублікована (" + ka.st + ")" : kq > q ? "к-сть більша " + kq : kq < q ? "к-сть менша " + kq : "ок";
    if (ka) r.Kurl = ka.url || "";
    // Епіцентр — тільки фід
    const [ei, e] = pick(F.E.byId, ids(F.E, vc));
    r.E = !e ? "нема у фіді" : e.av !== "true" ? "у фіді не в наявності" : "у фіді ок";
    if (q > 0) { all.push(r); ["P", "R", "K", "E"].forEach((x) => tally(sum[x], r[x].replace(/ \(.*$/, "").replace(/ \d+$/, ""))); if (["P", "R", "K"].some((x) => r[x] !== "ок") || r.E !== "у фіді ок") rows.push(r); }
    else {
      const o = [];
      if (p && p.st === "on_display" && p.pr === "available") o.push("Prom к-сть " + p.q);
      if (rz && rz.live && Number(rz.q) > 0) o.push("Rozetka к-сть " + rz.q);
      if (ka && /OnSale/.test(String(ka.st)) && Number(ka.sq != null ? ka.sq : ka.q) > 0) o.push("Kasta к-сть " + (ka.sq != null ? ka.sq : ka.q));
      if (o.length) over.push({ sku: k, nm, where: o, Pid: p && p.pid });
    }
  });
  const inStock = Object.keys(stock).filter((k) => stock[k] > 0 && !aliasTargets.has(k)).length;
  const out = { at: new Date().toISOString(), inStock, sum, problems: rows.length, oversell: over.length, err, rows, over, all };
  fs.mkdirSync(path.join(ROOT, "_diag"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "_diag", "own-live-audit.json"), JSON.stringify(out, null, 1));
  console.log("OWNAUDIT в_наявності_KeyCRM=" + inStock + " проблем=" + rows.length + " ризик_перепродажу=" + over.length);
  console.log("OWNAUDIT підсумок " + JSON.stringify(sum));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
