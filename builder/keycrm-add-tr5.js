"use strict";
// 27.12.2026 (Дмитро «так»): жіночі трусики, набір 5 шт — 5 розмірів у KeyCRM. Закупка 170 грн за набір з доставкою (Дмитро, 27.12.2026).
const fs = require("fs"), path = require("path");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim(), B = "https://openapi.keycrm.app/v1";
const H = { Authorization: "Bearer " + KEY, Accept: "application/json", "Content-Type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const D = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "_data", "extra-offers.json"), "utf8")).tr5;
async function call(m, u, b) { for (let a = 0; a < 3; a++) { const r = await fetch(B + u, { method: m, headers: H, body: b ? JSON.stringify(b) : undefined }); if (r.status === 429) { await sleep(5000); continue; } const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t.slice(0, 200); } await sleep(1100); return { status: r.status, body: j }; } }
const find = async (s) => (((await call("GET", "/offers?filter[sku]=" + encodeURIComponent(s))).body || {}).data || []).find((o) => o.sku === s);
(async () => {
  if (!KEY) throw new Error("немає ключа"); const fresh = [];
  for (const it of D.items) {
    if (await find(it.sku)) { console.log("KCLOG є " + it.sku); continue; }
    const r = await call("POST", "/products", { name: "Жіночі трусики, набір 5 шт, бавовна 95%, розмір " + it.size, sku: it.sku, barcode: it.ean, price: D.price, purchased_price: D.cost, currency_code: "UAH", description: "Набір 5 кольорів, зіп-пакет" });
    console.log("KCLOG " + it.sku + " HTTP " + r.status + (r.status >= 300 ? " " + JSON.stringify(r.body).slice(0, 200) : "")); if (r.status < 300) fresh.push(it);
  }
  if (fresh.length) { const s = await call("PUT", "/offers/stocks", { warehouse_id: 1, stocks: fresh.map((i) => ({ sku: i.sku, quantity: i.qty })) }); console.log("KCLOG залишки HTTP " + s.status + (s.status >= 300 ? " " + JSON.stringify(s.body).slice(0, 200) : "")); }
  { const u = []; for (const it of D.items) { const o = await find(it.sku); if (o && Number(o.purchased_price) !== D.cost) u.push({ id: o.id, sku: o.sku, purchased_price: D.cost }); } if (u.length) { const r = await call("PUT", "/offers", { offers: u }); console.log("KCLOG закупка HTTP " + r.status + (r.status >= 300 ? " " + JSON.stringify(r.body).slice(0, 200) : "")); } }
  await sleep(5000);
  for (const it of D.items) { const o = await find(it.sku); console.log("KCLOG перевірка " + JSON.stringify(o && { sku: o.sku, barcode: o.barcode, price: o.price, cost: o.purchased_price, qty: o.quantity })); }
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
