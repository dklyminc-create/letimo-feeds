"use strict";
// 11.12.2026 (Дмитро): точні залишки ДоРечі Аполло в бутику (перерахунок вручну). Виставляє кількість (не додає).
// Лог до/після → _diag/keycrm-set-stock.json
const fs = require("fs"), path = require("path");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const B = "https://openapi.keycrm.app/v1";
const H = { Authorization: "Bearer " + KEY, Accept: "application/json", "Content-Type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WH = 1; // склад «Бутик LETIMO (Роксолани, 3)» — той самий, що в keycrm-add-dr1013.js
const SET = { // 11.12.2026 11:44 інвентаризація взуття (сканер, сторінка «Інвентаризація LETIMO»); + по 1 шт відкладено на відправку: темно-сині 26, 27, бежеві 24
  "ABD0166R-BEIGE-23": 0,
  "ABD0166R-BEIGE-24": 1,
  "ABD0166R-BEIGE-25": 0,
  "ABD0166R-BEIGE-26": 1,
  "ABD0166R-BEIGE-27": 0,
  "ABD0166R-BEIGE-28": 0,
  "ABD0166R-BLACK-23": 0,
  "ABD0166R-BLACK-24": 0,
  "ABD0166R-BLACK-25": 0,
  "ABD0166R-BLACK-26": 0,
  "ABD0166R-BLACK-27": 0,
  "ABD0166R-BLACK-28": 0,
  "ABD0176R-NAVY-23": 2,
  "ABD0176R-NAVY-24": 2,
  "ABD0176R-NAVY-25": 4,
  "ABD0176R-NAVY-26": 1,
  "ABD0176R-NAVY-27": 2,
  "ABD0176R-NAVY-28": 2,
  "ABD0176R-FUCHSIA-23": 0,
  "ABD0176R-FUCHSIA-24": 1,
  "ABD0176R-FUCHSIA-25": 1,
  "ABD0176R-FUCHSIA-26": 1,
  "ABD0176R-FUCHSIA-27": 1,
  "ABD0176R-FUCHSIA-28": 1,
  "ABD0176R-BLACK-23": 2,
  "ABD0176R-BLACK-24": 2,
  "ABD0176R-BLACK-25": 4,
  "ABD0176R-BLACK-26": 2,
  "ABD0176R-BLACK-27": 4,
  "ABD0176R-BLACK-28": 1,
  "I3603R-A-BLACK-23": 1,
  "I3603R-A-BLACK-24": 1,
  "I3603R-A-BLACK-25": 4,
  "I3603R-A-BLACK-26": 3,
  "I3603R-A-BLACK-27": 1,
  "I3603R-A-BLACK-28": 0,
  "FD120-WHITE-18": 1,
  "FD120-WHITE-20": 0,
  "FD120-WHITE-21": 0,
  "ABQ0771R-CAMEL-23": 0,
  "ABQ0771R-CAMEL-24": 2,
  "ABQ0771R-CAMEL-25": 2,
  "ABQ0771R-CAMEL-26": 1,
  "ABQ0771R-CAMEL-27": 1,
  "ABQ0771R-CAMEL-28": 1,
  "XD198-NAVY-24": 1,
  "XD198-NAVY-25": 1,
  "XD198-NAVY-26": 0,
  "XD198-NAVY-27": 1,
  "XD198-NAVY-28": 1,
  "ABD0026R-BLACK-23": 0,
  "ABD0026R-BLACK-24": 0,
  "ABD0026R-BLACK-25": 2,
  "ABD0026R-BLACK-26": 0,
  "ABD0026R-BLACK-27": 0,
  "ABD0026R-BLACK-28": 1,
  "ABD0156R-BLACK-23": 1,
  "ABD0156R-BLACK-24": 1,
  "ABD0156R-BLACK-25": 2,
  "ABD0156R-BLACK-26": 0,
  "ABD0156R-BLACK-27": 2,
  "ABD0156R-BLACK-28": 0,
  "ABD5521R-BROWN-22": 1,
  "ABD5521R-BROWN-23": 1,
  "ABD5521R-BROWN-24": 2,
  "ABD5521R-BROWN-25": 1,
  "ABD5521R-BROWN-26": 1,
  "ABD5521R-BROWN-27": 1,
  "ABD5521R-BLACK-22": 0,
  "ABD5521R-BLACK-23": 1,
  "ABD5521R-BLACK-24": 2,
  "ABD5521R-BLACK-25": 2,
  "ABD5521R-BLACK-26": 1,
  "ABD5521R-BLACK-27": 1,
  "HA828-3-PINK-23": 0,
  "HA828-3-PINK-24": 1,
  "HA828-3-PINK-25": 1,
  "HA828-3-PINK-26": 1,
  "HA828-3-PINK-27": 1,
  "HA828-3-PINK-28": 0,
  "KA799-4-PINK-22": 1,
  "KA799-4-PINK-23": 1,
  "KA799-4-PINK-24": 1,
  "KA799-4-PINK-25": 1,
  "KA799-4-PINK-26": 1,
  "KA799-4-PINK-27": 1,
  "DR-1908-15": 2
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
