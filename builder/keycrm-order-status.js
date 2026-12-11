"use strict";
// 11.12.2026 (Дмитро «скасовуй»): замовлення №207 (фуксія 27) і №186 (I3603R чорні 27) — «Новий» з кінця листопада → «Скасовано», знімаємо резерв.
// Лог до/після → _diag/keycrm-order-status.json
const fs = require("fs"), path = require("path");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const B = "https://openapi.keycrm.app/v1";
const H = { Authorization: "Bearer " + KEY, Accept: "application/json", "Content-Type": "application/json" };
const ORDERS = [207, 186], STATUS = 19, SKUS = ["ABD0176R-FUCHSIA-27", "I3603R-A-BLACK-27"]; // 19 = «Скасовано»
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, url, body) {
  for (let a = 0; a < 3; a++) {
    const r = await fetch(B + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429) { await sleep(5000); continue; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t.slice(0, 300); }
    await sleep(1100); return { status: r.status, body: j };
  }
}
async function offer(sku) { const r = await call("GET", "/offers?filter[sku]=" + encodeURIComponent(sku)); const o = ((r.body && r.body.data) || []).find((x) => x.sku === sku); return o && { qty: o.quantity, reserve: o.in_reserve }; }
(async () => {
  const log = { at: new Date().toISOString(), orders: [] };
  for (const sku of SKUS) log["before_" + sku] = await offer(sku);
  for (const id of ORDERS) {
    const b = await call("GET", "/order/" + id); const e = { id, before: b.body && b.body.status_id };
    if (!b.body || b.body.status_id !== 1) e.skip = "статус не «Новий» (1) — не чіпаю";
    else e.update = (await call("PUT", "/order/" + id, { status_id: STATUS, manager_comment: "11.12.2026: висіло «Новий» з листопада, тримало резерв — скасовано (Дмитро)" })).status;
    await sleep(3000); const a = await call("GET", "/order/" + id); e.after = a.body && a.body.status_id; log.orders.push(e);
  }
  await sleep(4000);
  for (const sku of SKUS) log["after_" + sku] = await offer(sku);
  try { fs.writeFileSync(path.join(__dirname, "..", "_diag", "keycrm-order-status.json"), JSON.stringify(log, null, 1)); } catch (e) {}
  console.log("KCLOG " + JSON.stringify(log));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
