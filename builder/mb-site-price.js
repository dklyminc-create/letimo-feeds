"use strict";
// 08.12.2026 (Дмитро): MagBaby на САЙТІ letimo.com.ua — щонайменше 100 грн прибутку з кожного товару.
// Ціна сайту = max(РРЦ MagBaby, закупка з кабінету box.magbaby.ua + 100), округлено ВГОРУ до 5 грн.
// Дані: _data/mb-stock.json (builder/mb-cabinet.js): items[артикул сайту] = [РРЦ, кількість, закупка].
// Запис на сайт — лише коли _data/mb-site-price-live.txt = 1; інакше пробний режим. Знімок «було → стало» — _data/mb-site-price-log.json.
const fs = require("fs"), path = require("path");
const DATA = path.join(__dirname, "..", "_data");
const HS = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const MIN_PROFIT = 100, ROUND = 5, MAX_AGE_H = 3;
const LIVE = (() => { try { return fs.readFileSync(path.join(DATA, "mb-site-price-live.txt"), "utf8").trim() === "1"; } catch (e) { return false; } })();
const CHECK = { "2741872708": 250 }; // контроль від Дмитра: сумка в пологовий, чорна XL
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function hs(fn, body) {
  for (let a = 0; a < 5; a++) {
    let st = 0, t = "";
    try { const r = await fetch(HS + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) }); st = r.status; t = await r.text(); return JSON.parse(t); }
    catch (e) { if (a === 4) throw new Error("Horoshop " + fn + " (" + (st || e.message) + "): " + t.slice(0, 150)); await sleep(5000 * (a + 1)); }
  }
}
let TOKEN = null, TOKEN_AT = 0;
async function token() { if (TOKEN && Date.now() - TOKEN_AT < 480000) return TOKEN; const j = await hs("auth", { login: LOGIN, password: PASS }); if (j.status !== "OK") throw new Error("Horoshop auth: " + j.status); TOKEN = j.response.token; TOKEN_AT = Date.now(); return TOKEN; }
const target = (rrp, buy) => Math.ceil(Math.max(rrp || 0, buy + MIN_PROFIT) / ROUND) * ROUND;
const ttl = (p) => { const t = p.title; return String(t && typeof t === "object" ? (t.ua || t.uk || t.ru || "") : t || "").trim(); };
(async () => {
  if (fs.existsSync(path.join(DATA, "mb-alert.txt"))) { console.log("MagBaby: дані кабінету не оновлені (mb-alert.txt) — ціни сайту не чіпаю"); return; }
  const mb = JSON.parse(fs.readFileSync(path.join(DATA, "mb-stock.json"), "utf8"));
  const age = (Date.now() - Date.parse(mb.t)) / 3600000;
  if (!(age < MAX_AGE_H)) { console.log("MagBaby: mb-stock.json старий (" + age.toFixed(1) + " год) — ціни сайту не чіпаю"); process.exitCode = 1; return; }
  const items = mb.items, arts = Object.keys(items).filter((k) => items[k].length > 2 && items[k][2] > 0);
  if (!LOGIN || !PASS) { console.log("HS_LOGIN / HS_PASSWORD не задано"); process.exitCode = 1; return; }
  const cur = new Map(); let sample = null;
  for (let i = 0; i < arts.length; i += 100) {
    const j = await hs("catalog/export", { token: await token(), expr: { article: arts.slice(i, i + 100) }, limit: 500 });
    if (j.status === "OK") (j.response.products || []).forEach((p) => { if (!p.article) return; if (!sample) sample = Object.keys(p); cur.set(String(p.article).trim(), { price: Number(p.price) || 0, old: Number(p.price_old || p.old_price) || 0, title: ttl(p) }); });
    else if (j.status !== "EMPTY") throw new Error("Horoshop export: " + j.status);
  }
  console.log("Поля товару в API: " + (sample || []).join(","));
  // разове повернення: ціни, які запис 08.12 12:57 ЗНИЗИВ (було > стало), повертаємо на «було»
  const RESTORE = {};
  try { const L = JSON.parse(fs.readFileSync(path.join(DATA, "mb-site-price-log.json"), "utf8")); (L[0] && L[0].at < "2026-12-08T11:00:00Z" ? L[0].changes : []).forEach(([a, was, now]) => { if (was > now) RESTORE[a] = was; }); } catch (e) {}
  console.log("До повернення (знижені 08.12): " + Object.keys(RESTORE).length);
  const upd = []; let up = 0, down = 0, inStockLow = 0;
  cur.forEach((c, a) => {
    const [rrp, q, buy] = items[a];
    if (q > 0 && rrp - buy < MIN_PROFIT) inStockLow++;
    const np = target(rrp, buy);
    // 08.12.2026 13:01 Дмитро: «нижче РРЦ не став, вище можна» — ціну лише піднімаємо; дорожчі за формулу не чіпаємо.
    let want = np;
    if (RESTORE[a] && RESTORE[a] > want) want = RESTORE[a]; // разово: повернути ціни, знижені о 12:57
    if (want - c.price >= 1) { upd.push({ article: a, was: c.price, price: want, rrp, buy, q, title: c.title.slice(0, 60) }); if (want > c.price) up++; else down++; }
  });
  console.log("MagBaby на сайті знайдено: " + cur.size + " з " + arts.length + "; у наявності з РРЦ − закупка < 100: " + inStockLow);
  console.log("Змінити ціну: " + upd.length + " (вгору " + up + ", вниз " + down + ")");
  // контрольні товари
  for (const a of Object.keys(CHECK)) { const c = cur.get(a); console.log("КОНТРОЛЬ " + a + ": " + (c ? c.title + " | зараз " + c.price + " | РРЦ " + items[a][0] + " | закупка " + items[a][2] + " → " + target(items[a][0], items[a][2]) + " (очікується " + CHECK[a] + ")" : "немає на сайті")); }
  [["Царапки", "Abel"], ["Alex", "біл", "104"]].forEach((ws) => { cur.forEach((c, a) => { if (ws.every((w) => c.title.toLowerCase().includes(w.toLowerCase()))) console.log("КОНТРОЛЬ " + a + ": " + c.title + " | зараз " + c.price + " | РРЦ " + items[a][0] + " | закупка " + items[a][2] + " → " + target(items[a][0], items[a][2])); }); });
  upd.slice(0, 15).forEach((x) => console.log("  " + x.article + " " + x.title + ": " + x.was + " → " + x.price + " (РРЦ " + x.rrp + ", закупка " + x.buy + ")"));
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "mb-site-price-plan.json"), JSON.stringify({ at: new Date().toISOString(), live: LIVE, found: cur.size, inStockLow, changes: upd }, null, 0));
  if (!LIVE) { console.log("Пробний режим — на сайт нічого не записано"); return; }
  if (!upd.length) return;
  const LOG = path.join(DATA, "mb-site-price-log.json"); let log = []; try { log = JSON.parse(fs.readFileSync(LOG, "utf8")); } catch (e) {}
  let sent = 0; const errors = [];
  for (let i = 0; i < upd.length; i += 100) {
    const part = upd.slice(i, i + 100).map((x) => ({ article: x.article, price: x.price }));
    const j = await hs("catalog/import", { token: await token(), products: part });
    if (j.status !== "OK" && j.status !== "WARNING") { errors.push(j.status + " " + JSON.stringify(j.response || {}).slice(0, 200)); continue; }
    sent += part.length;
  }
  log.push({ at: new Date().toISOString(), changes: upd.map((x) => [x.article, x.was, x.price]) });
  fs.writeFileSync(LOG, JSON.stringify(log.slice(-40)));
  console.log("Сайт: записано " + sent + " з " + upd.length + (errors.length ? "; " + errors.slice(0, 3).join(" | ") : ""));
  if (sent < upd.length) process.exitCode = 1;
})().catch((e) => { console.log("Помилка: " + e.message); process.exitCode = 1; });
