"use strict";
// 28.11.2026 (Дмитро): штрихкод = артикул для LETIMO-096/097 у KeyCRM + перевірка закупки. → _diag/keycrm-handmade-barcode.json
const fs = require("fs"), path = require("path");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const B = "https://openapi.keycrm.app/v1";
const H = { Authorization: "Bearer " + KEY, Accept: "application/json", "Content-Type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WANT = { "LETIMO-096": 1000, "LETIMO-097": 1100 };
async function call(method, url, body) {
  for (let a = 0; a < 3; a++) {
    const r = await fetch(B + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429) { await sleep(5000); continue; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t.slice(0, 300); }
    await sleep(1100); return { status: r.status, body: j };
  }
}
const pick = (o) => ({ id: o.id, sku: o.sku, barcode: o.barcode, price: o.price, purchased_price: o.purchased_price, qty: o.quantity });
(async () => {
  const log = { at: new Date().toISOString() };
  const offers = [];
  for (const sku of Object.keys(WANT)) {
    const r = await call("GET", "/offers?filter[sku]=" + sku);
    const o = (r.body.data || []).find((x) => x.sku === sku); if (o) offers.push(o);
  }
  log.before = offers.map(pick);
  log.update = await call("PUT", "/offers", { offers: offers.map((o) => ({ id: o.id, sku: o.sku, barcode: o.sku, purchased_price: WANT[o.sku] })) });
  const after = [];
  for (const sku of Object.keys(WANT)) { const r = await call("GET", "/offers?filter[sku]=" + sku); const o = (r.body.data || []).find((x) => x.sku === sku); if (o) after.push(pick(o)); }
  log.after = after;
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "keycrm-handmade-barcode.json"), JSON.stringify(log, null, 1));
  console.log(JSON.stringify(log));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
