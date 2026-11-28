"use strict";
// 28.11.2026 (Дмитро: «готово»): завести в KeyCRM 2 кардигани LETIMO Handmade, закупка 1000/1100, по 1 шт.
const fs = require("fs"), path = require("path");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const B = "https://openapi.keycrm.app/v1";
const H = { Authorization: "Bearer " + KEY, Accept: "application/json", "Content-Type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ITEMS = [
  { sku: "LETIMO-096", name: "Кардиган LETIMO Handmade плюшевий з молочними квітами, какао, 74–80", price: 1700, purchased_price: 1000 },
  { sku: "LETIMO-097", name: "Кардиган LETIMO Handmade плюшевий з рожевими квітами, какао, 92–104", price: 1800, purchased_price: 1100 },
];
async function call(method, url, body) {
  for (let a = 0; a < 3; a++) {
    const r = await fetch(B + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429) { await sleep(5000); continue; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t.slice(0, 300); }
    await sleep(1100);
    return { status: r.status, body: j };
  }
}
(async () => {
  const log = { at: new Date().toISOString(), products: [], stock: null };
  if (!KEY) throw new Error("немає ключа");
  const smp = await call("GET", "/offers/stocks?limit=5&include=warehouse&filter[details]=true");
  log.sample = smp.body && smp.body.data ? smp.body.data.slice(0, 3) : smp;
  const row = (smp.body && smp.body.data || []).find((o) => o.warehouse_id || (o.warehouse && o.warehouse.id) || (Array.isArray(o.warehouse) && o.warehouse[0]));
  const whId = row && (row.warehouse_id || (row.warehouse && row.warehouse.id) || (Array.isArray(row.warehouse) && row.warehouse[0].id));
  const whs = whId ? [{ id: whId }] : [];
  log.warehouseId = whId || null;
  for (const it of ITEMS) {
    const ex = await call("GET", "/offers?filter[sku]=" + encodeURIComponent(it.sku));
    if (ex.status === 200 && (ex.body.data || []).some((o) => o.sku === it.sku)) { log.products.push({ sku: it.sku, skipped: true }); continue; }
    const r = await call("POST", "/products", { name: it.name, sku: it.sku, price: it.price, purchased_price: it.purchased_price, currency_code: "UAH", description: "Ручна робота, пряжа Alize Puffy Fine 329" });
    log.products.push({ sku: it.sku, status: r.status, id: r.body && r.body.id, err: r.status >= 300 ? r.body : undefined });
  }
  // залишок 1 шт на першому (основному) складі
  const w = whs[0];
  if (w) {
    log.stock = await call("PUT", "/offers/stocks", { warehouse_id: w.id, stocks: ITEMS.map((i) => ({ sku: i.sku, quantity: 1 })) });
    const chk = await call("GET", "/offers/stocks?filter[sku]=" + ITEMS.map((i) => i.sku).join(",") + "&include=warehouse");
    log.stockCheck = chk;
  }
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "keycrm-add-handmade.json"), JSON.stringify(log, null, 1));
  console.log(JSON.stringify(log).slice(0, 1500));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
