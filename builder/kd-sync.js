"use strict";
// 29.11.2026 (рішення Дмитра): іграшки Kiddisvit — усе з B2B API Kiddisvit, без пошти й без браузера.
//   Сайт:        ціна = max(РРЦ, дроп + 100)                        — мінімум 100 грн прибутку з іграшки
//   Маркетплейси: ціна = max(РРЦ × 1,2, (дроп + 100) / (1 − комісія)) — рахує фід-збирач (kdMpPrice_ у letimo-prom-feed-v2.gs)
//   РРЦ = звичайна РРЦ Kiddisvit (без акції), дроп = поточна ціна клієнта (з акцією, якщо є).
//   Наявність на сайті: є в API і залишок > 0 → «В наявності» (кількість = сума по складах); немає в API або 0 → «Немає в наявності».
// Замінює: kdSync/kdSitePrices (Apps Script, прайс із пошти) і щоденне оновлення наявності через Chrome.
// Вихід: _data/kd-prices.json ({src, p: {артикул: [РРЦ, дроп]}, q: {артикул: залишок}}) — для фідів маркетплейсів;
//        _data/kd-sync-log.json — журнал змін на сайті (старі значення для відкату).
// Запобіжники: < 1500 товарів з API — нічого не змінюємо; > 400 іграшок мали б стати «Немає в наявності» за раз — нічого не змінюємо.
// Секрети: KDS_TOKEN (API Kiddisvit), HS_LOGIN / HS_PASSWORD (API Хорошопа).
// Бойовий режим для сайту: _data/kd-sync-live.txt = «1» (або KD_SYNC_LIVE=1); інакше — лише звіт.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const DATA = path.join(ROOT, "_data");
const KDS = "https://b2b.kiddisvit.ua/api/v2/";
const HS = "https://letimo.com.ua/api/";
const SRC = "https://letimo.com.ua/content/export/9aec9cbbb7b577072f1ee03a1e75285a.xml";
const TOY_CATS = ["1170", "1171", "1172", "1173", "1174", "1175", "1176", "1177", "1178", "1179", "1180", "1181"];
const MIN_API = 1500, MAX_OFF = 400, MIN_PROFIT = 100;
const IN = "В наявності", OUT = "Немає в наявності";
const KTOKEN = String(process.env.KDS_TOKEN || "").trim();
const LOGIN = String(process.env.HS_LOGIN || "").trim();
const PASS = String(process.env.HS_PASSWORD || "");
const liveFile = path.join(DATA, "kd-sync-live.txt");
const PAUSE = require("./supplier-pause").active("kiddisvit");
const LIVE = String(process.env.KD_SYNC_LIVE || "") === "1" || (fs.existsSync(liveFile) && fs.readFileSync(liveFile, "utf8").trim() === "1");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 01.12.2026 (Дмитро): фактична закупка більша за clientPrice з API — пляшечка 838570: API 334.62, заплачено 354.66 (+6%).
// Рахуємо заробіток від закупки = дроп × KD_COST_K. Те саме число — у фід-збирачі (KD_COST_K у letimo-prom-feed-v2.gs).
const KD_COST_K = 1.06;
function sitePrice(rrp, drop) {
  const base = rrp > 0 ? rrp : drop / 0.74;
  return Math.max(Math.round(base), Math.ceil(drop * KD_COST_K + MIN_PROFIT));
}

async function kds(fn, body) {
  for (let a = 0; a < 6; a++) {
    try {
      const r = await fetch(KDS + fn, {
        method: body ? "POST" : "GET",
        headers: { Authorization: "Bearer " + KTOKEN, "Content-Type": "application/json", Accept: "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const t = await r.text();
      if (r.status !== 200) throw new Error("HTTP " + r.status + ": " + t.slice(0, 150));
      return JSON.parse(t);
    } catch (e) { if (a === 5) throw new Error("Kiddisvit " + fn.split("/").slice(0, 3).join("/") + ": " + e.message); await sleep(/HTTP 429/.test(e.message) ? 20000 * (a + 1) : 5000 * (a + 1)); } // 15.12.2026: 429 від Kiddisvit — чекаємо довше, а не падаємо
  }
}

async function hs(fn, body) {
  for (let a = 0; a < 5; a++) {
    let st = 0, t = "";
    try {
      const r = await fetch(HS + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
      st = r.status; t = await r.text();
      return JSON.parse(t);
    } catch (e) { if (a === 4) throw new Error("Horoshop " + fn + " (" + (st || e.message) + "): " + t.slice(0, 150)); await sleep(5000 * (a + 1)); }
  }
}
let TOKEN = null, TOKEN_AT = 0;
async function token() {
  if (TOKEN && Date.now() - TOKEN_AT < 480000) return TOKEN;
  const j = await hs("auth", { login: LOGIN, password: PASS });
  if (j.status !== "OK") throw new Error("Horoshop auth: " + j.status);
  TOKEN = j.response.token; TOKEN_AT = Date.now();
  return TOKEN;
}
function presText(p) {
  const v = p && p.presence;
  if (v == null) return "";
  if (typeof v === "string") return v.trim();
  const t = v.value || v.title || v.ua || "";
  return String(typeof t === "object" ? (t.ua || t.uk || "") : t).trim();
}

(async () => {
  if (!KTOKEN) { console.log("KDS_TOKEN не задано — пропускаю (додайте секрет у Settings → Secrets → Actions)"); process.exitCode = 1; return; }

  // 1) Kiddisvit API
  const cl = (await kds("clients/list")).data.clients[0];
  const prods = (await kds("catalog/products/ua/1")).data.products || [];
  const id2sku = {};
  prods.forEach((p) => { id2sku[String(p.productID)] = String(p.sku || "").trim(); });
  const ids = prods.map((p) => p.productID);
  const P = {}, Q = {};
  for (let i = 0; i < ids.length; i += 200) {
    const j = await kds("products/rests/prices", {
      clientID: cl.ClientID, ContractID: cl.ContractID,
      warehouses: [{ warehouseID: "Dnepr" }, { warehouseID: "NTV20" }, { warehouseID: "NTV30" }],
      products: ids.slice(i, i + 200),
    });
    const list = (j.data && (j.data.products || j.data)) || [];
    (Array.isArray(list) ? list : []).forEach((x) => {
      const sku = id2sku[String(x.ProductID)] || String(x.ProductArticle || "").trim();
      if (!sku) return;
      let q = 0; (x.rest || []).forEach((r) => { q += Number(r.Rest) || 0; });
      const rrp = Math.max(Number(x.retailPriceWithoutAction) || 0, Number(x.retailPrice) || 0);
      const drop = Number(x.clientPrice) || Number(x.clientPriceWithoutAction) || 0;
      Q[sku] = (Q[sku] || 0) + q;
      if (drop > 0) P[sku] = [rrp, drop];
    });
    await sleep(300);
  }
  const nApi = Object.keys(Q).length;
  console.log("Kiddisvit API: товарів у наявності " + prods.length + ", із залишками " + nApi + ", із цінами " + Object.keys(P).length);
  if (nApi < MIN_API || Object.keys(P).length < MIN_API) {
    console.log("ЗАПОБІЖНИК: з API отримано менше " + MIN_API + " товарів — нічого не оновлюю");
    process.exitCode = 1; return;
  }
  fs.writeFileSync(path.join(DATA, "kd-prices.json"), JSON.stringify({ src: "api " + new Date().toISOString(), p: P, q: Q }));

  // 2) Іграшки на сайті (розділ «Іграшки», категорії 1170–1181) — з експорту Хорошопа
  if (!LOGIN || !PASS) { console.log("HS_LOGIN / HS_PASSWORD не задано — сайт пропускаю"); process.exitCode = 1; return; }
  let xr = null;
  for (let a = 0; a < 4 && !xr; a++) { try { xr = await fetch(SRC, { headers: { "Accept-Encoding": "identity" } }); } catch (e) { if (a === 3) throw new Error("Експорт сайту: " + e.message); await sleep(10000); } }
  if (xr.status !== 200) throw new Error("Експорт сайту HTTP " + xr.status);
  const xml = await xr.text();
  const toys = new Set();
  const re = /<offer\b[^>]*>([\s\S]*?)<\/offer>/g;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[1];
    const c = (b.match(/<categoryId>(\d+)<\/categoryId>/) || [])[1];
    if (TOY_CATS.indexOf(c) < 0) continue;
    const a = ((b.match(/<vendorCode>(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?<\/vendorCode>/) || [])[1] || "").trim();
    if (a) toys.add(a);
  }
  const arts = [...toys];
  const inApi = arts.filter((a) => Q[a] !== undefined).length;
  console.log("Сайт: іграшок у розділі «Іграшки» " + arts.length + ", з них є в API Kiddisvit " + inApi);
  if (arts.length < 500) { console.log("ЗАПОБІЖНИК: з експорту сайту прочитано замало іграшок — нічого не змінюю"); process.exitCode = 1; return; }

  const cur = new Map();
  let hasQty = false;
  for (let i = 0; i < arts.length; i += 100) {
    let j = null;
    for (let a = 0; a < 5; a++) { // 15.12.2026: Horoshop інколи віддає HTTP_ERROR під навантаженням — повторюємо партію, а не валимо весь запуск
      j = await hs("catalog/export", { token: await token(), expr: { article: arts.slice(i, i + 100) }, limit: 500 });
      if (j.status === "OK" || j.status === "EMPTY") break;
      await sleep(10000 * (a + 1));
    }
    if (j.status === "OK") (j.response.products || []).forEach((p) => {
      if (!p.article) return;
      if ("quantity" in p) hasQty = true;
      cur.set(String(p.article).trim(), { price: Number(p.price) || 0, pres: presText(p), qty: p.quantity == null ? null : Number(p.quantity) });
    });
    else if (j.status !== "EMPTY") throw new Error("Horoshop export: " + j.status);
  }

  const upd = [];
  let toOff = 0, toOn = 0, priceCh = 0, qtyCh = 0;
  cur.forEach((c, a) => {
    const u = { article: a }, was = {};
    if (Q[a] !== undefined) {
      const q = Q[a];
      const wp = q > 0 && !PAUSE ? IN : OUT; // 29.12.2026: відпустка Kiddisvit
      if (c.pres !== wp) { u.presence = wp; was.pres = c.pres; if (wp === OUT) toOff++; else toOn++; }
      if (hasQty && c.qty !== (PAUSE ? 0 : q)) { u.quantity = PAUSE ? 0 : q; was.qty = c.qty; qtyCh++; }
      if (P[a]) {
        const np = sitePrice(P[a][0], P[a][1]);
        if (Math.abs(c.price - np) >= 1) { u.price = np; was.price = c.price; priceCh++; }
      }
    } else {
      if (c.pres !== OUT) { u.presence = OUT; was.pres = c.pres; toOff++; }
      if (hasQty && c.qty) { u.quantity = 0; was.qty = c.qty; qtyCh++; }
    }
    if (Object.keys(u).length > 1) upd.push({ u, was });
  });
  console.log("Сайт: знайдено через API Хорошопа " + cur.size + ". Змінити: " + upd.length +
    " (ціна " + priceCh + ", вимкнути " + toOff + ", увімкнути " + toOn + ", кількість " + qtyCh + (hasQty ? "" : " — поля кількості в API немає") + ")");
  upd.slice(0, 12).forEach((x) => console.log("  " + x.u.article + ": " + JSON.stringify(x.was) + " → " + JSON.stringify(Object.assign({}, x.u, { article: undefined }))));

  if (toOff > MAX_OFF && !PAUSE) { console.log("ЗАПОБІЖНИК: «Немає в наявності» мало б стати " + toOff + " іграшок (> " + MAX_OFF + ") — нічого не змінюю"); process.exitCode = 1; return; }
  if (!LIVE) { console.log("Пробний режим (kd-sync-live.txt ≠ 1) — на сайт нічого не записано"); return; }
  if (!upd.length) return;

  let sent = 0; const errors = [];
  for (let i = 0; i < upd.length; i += 100) {
    const part = upd.slice(i, i + 100).map((x) => x.u);
    const j = await hs("catalog/import", { token: await token(), products: part });
    if (j.status !== "OK" && j.status !== "WARNING") { errors.push(j.status + " " + JSON.stringify(j.response || {}).slice(0, 200)); continue; }
    if (j.status === "WARNING" && errors.length < 3) errors.push("WARNING " + JSON.stringify(j.response || {}).slice(0, 200));
    sent += part.length;
  }
  const LOG = path.join(DATA, "kd-sync-log.json");
  let log = [];
  try { log = JSON.parse(fs.readFileSync(LOG, "utf8")); } catch (e) {}
  log.push({ at: new Date().toISOString(), changes: upd.map((x) => [x.u.article, x.was, Object.assign({}, x.u, { article: undefined })]) });
  fs.writeFileSync(LOG, JSON.stringify(log.slice(-60)));
  console.log("Сайт: записано " + sent + " з " + upd.length + (errors.length ? "; " + errors.slice(0, 5).join(" | ") : ""));
  if (sent < upd.length) process.exitCode = 1;
})().catch((e) => { console.log("Помилка: " + e.message); process.exitCode = 1; });
