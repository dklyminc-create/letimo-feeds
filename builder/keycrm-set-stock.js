"use strict";
// 11.12.2026 (Дмитро): точні залишки ДоРечі Аполло в бутику (перерахунок вручну). Виставляє кількість (не додає).
// Лог до/після → _diag/keycrm-set-stock.json
const fs = require("fs"), path = require("path");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const B = "https://openapi.keycrm.app/v1";
const H = { Authorization: "Bearer " + KEY, Accept: "application/json", "Content-Type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WH = 1; // склад «Бутик LETIMO (Роксолани, 3)» — той самий, що в keycrm-add-dr1013.js
const SET = {
  "DR-2076-74": 1, "DR-2076-80": 1, "DR-2076-86": 0, "DR-2076-92": 0, // Аполло Чорний
  "DR-2118-80": 1, "DR-2118-86": 2,                                   // Аполло Мамонт
  "DR-2119-80": 2,                                                    // Аполло Перший сніг
};
async function call(method, url, body) {
  for (let a = 0; a < 3; a++) {
    const r = await fetch(B + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429) { await sleep(5000); continue; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t.slice(0, 300); }
    await sleep(1100); return { status: r.status, body: j };
  }
}
async function offer(sku) { const r = await call("GET", "/offers?filter[sku]=" + encodeURIComponent(sku)); return ((r.body && r.body.data) || []).find((o) => o.sku === sku); }
const pick = (o) => o && ({ id: o.id, sku: o.sku, qty: o.quantity, reserve: o.in_reserve });
(async () => {
  if (!KEY) throw new Error("немає ключа");
  const log = { at: new Date().toISOString(), items: [] };
  const stocks = [];
  for (const sku of Object.keys(SET)) {
    const o = await offer(sku);
    log.items.push({ sku, want: SET[sku], before: pick(o) || "НЕМАЄ В KEYCRM" });
    if (o) stocks.push({ sku, quantity: SET[sku] });
  }
  log.stock = await call("PUT", "/offers/stocks", { warehouse_id: WH, stocks });
  await sleep(5000);
  for (const e of log.items) e.after = pick(await offer(e.sku));
  fs.mkdirSync(path.join(__dirname, "..", "_diag"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "keycrm-set-stock.json"), JSON.stringify(log, null, 1));
  console.log(JSON.stringify(log));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
