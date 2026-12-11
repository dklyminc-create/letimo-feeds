"use strict";
// 11.12.2026 (Дмитро «так»): замовлення KeyCRM №259 (сайт, №38, дутики Apawwa 27) → «Скасовано»: посилка повернулась, товар у бутику.
// Лог до/після → _diag/keycrm-order-status.json
const fs = require("fs"), path = require("path");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const B = "https://openapi.keycrm.app/v1";
const H = { Authorization: "Bearer " + KEY, Accept: "application/json", "Content-Type": "application/json" };
const ORDER = 259, STATUS = 19; // 19 = «Скасовано»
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
  const log = { at: new Date().toISOString() };
  const b = await call("GET", "/order/" + ORDER);
  log.before = b.body && { id: b.body.id, status_id: b.body.status_id };
  log.offerBefore = await offer("ABD0176R-NAVY-27");
  if (!b.body || b.body.status_id !== 9) { log.skip = "статус не «Доставляється» (9) — не чіпаю"; }
  else log.update = await call("PUT", "/order/" + ORDER, { status_id: STATUS, manager_comment: "11.12.2026: посилка повернулась, дутики 27 у бутику — скасовано (Дмитро)" });
  await sleep(4000);
  const a = await call("GET", "/order/" + ORDER);
  log.after = a.body && { id: a.body.id, status_id: a.body.status_id };
  log.offerAfter = await offer("ABD0176R-NAVY-27");
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "keycrm-order-status.json"), JSON.stringify(log, null, 1));
  console.log(JSON.stringify(log).slice(0, 1500));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
