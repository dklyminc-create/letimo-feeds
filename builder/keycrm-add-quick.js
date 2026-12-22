"use strict";
// 11.12.2026 (Дмитро): швидке додавання товару для продажу в бутику (POS). → _diag/keycrm-add-quick.json
const fs = require("fs"), path = require("path");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const B = "https://openapi.keycrm.app/v1";
const H = { Authorization: "Bearer " + KEY, Accept: "application/json", "Content-Type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WH = 1, CAT = undefined;
const ITEMS = [
  { sku: "DR-1812-F", name: "Конверт зимовий ДоРечі Тренд на флісі, бежевий", price: 3600, purchased_price: 1800, qty: 1 }, // 22.12.2026 (Дмитро): 1 шт, ціна 3600; закупка = ціна ÷ 2 (накладної немає)
];
async function call(method, url, body) {
  for (let a = 0; a < 3; a++) {
    const r = await fetch(B + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429) { await sleep(5000); continue; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t.slice(0, 300); }
    await sleep(1100); return { status: r.status, body: j };
  }
}
async function offer(sku) { const r = await call("GET", "/offers?filter[sku]=" + encodeURIComponent(sku)); return ((r.body && r.body.data) || []).find((o) => o.sku === sku); }
const pick = (o) => o && ({ id: o.id, sku: o.sku, barcode: o.barcode, price: o.price, purchased_price: o.purchased_price, qty: o.quantity, reserve: o.in_reserve });
(async () => {
  if (!KEY) throw new Error("немає ключа");
  const log = { at: new Date().toISOString(), items: [] };
  // режим «виправити залишок»: виставити точну кількість (не додавати), якщо зараз менше
  if (process.env.MODE === "price") { // 29.11.2026 14:16 Дмитро: «став по 3350»
    const offs = []; for (const it of ITEMS) { const o = await offer(it.sku); if (o) offs.push({ id: o.id, sku: o.sku, price: it.price }); }
    log.update = await call("PUT", "/offers", { offers: offs }); await sleep(3000);
    for (const it of ITEMS) log.items.push({ sku: it.sku, after: pick(await offer(it.sku)) });
    fs.writeFileSync(path.join(__dirname, "..", "_diag", "keycrm-add-quick.json"), JSON.stringify(log, null, 1));
    console.log(JSON.stringify(log)); return;
  }
  if (process.env.MODE === "fix") {
    const fix = [];
    for (const it of ITEMS) { const o = await offer(it.sku); log.items.push({ sku: it.sku, before: pick(o) }); if (o && (Number(o.quantity) || 0) < it.qty) fix.push({ sku: it.sku, quantity: it.qty }); }
    if (fix.length) log.stock = await call("PUT", "/offers/stocks", { warehouse_id: WH, stocks: fix });
    log.stocksSent = fix; await sleep(5000);
    for (const e of log.items) e.after = pick(await offer(e.sku));
    fs.writeFileSync(path.join(__dirname, "..", "_diag", "keycrm-add-quick.json"), JSON.stringify(log, null, 1));
    console.log(JSON.stringify(log)); return;
  }
  const stocks = [];
  for (const it of ITEMS) {
    const ex = await offer(it.sku);
    const e = { sku: it.sku, before: pick(ex) };
    if (!ex) {
      const r = await call("POST", "/products", { name: it.name, sku: it.sku, barcode: it.sku.replace(/[^A-Za-z0-9]/g, ""), price: it.price, purchased_price: it.purchased_price, currency_code: "UAH", category_id: CAT, description: "ДоРечі, власний склад, 22.12.2026" });
      e.create = { status: r.status, id: r.body && r.body.id, err: r.status >= 300 ? r.body : undefined };
      stocks.push({ sku: it.sku, quantity: it.qty });
    } else {
      // уже є в KeyCRM — ціну/закупку оновлюємо, кількість додаємо до наявної
      e.update = await call("PUT", "/offers", { offers: [{ id: ex.id, sku: ex.sku, price: it.price, purchased_price: it.purchased_price, barcode: ex.barcode || it.sku.replace(/[^A-Za-z0-9]/g, "") }] });
      stocks.push({ sku: it.sku, quantity: (Number(ex.quantity) || 0) + it.qty });
    }
    log.items.push(e);
  }
  log.stock = await call("PUT", "/offers/stocks", { warehouse_id: WH, stocks });
  log.stocksSent = stocks;
  for (const e of log.items) e.after = pick(await offer(e.sku));
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "keycrm-add-quick.json"), JSON.stringify(log, null, 1));
  console.log(JSON.stringify(log).slice(0, 2000));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
