"use strict";
// Діагностика (лише читання): оплачені замовлення за період — метод оплати, каса, чек.
const fs = require("fs");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const FROM = process.env.FROM || "2026-12-01";
const API = "https://openapi.keycrm.app/v1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(u) { const r = await fetch(API + u, { headers: { Authorization: "Bearer " + KEY, Accept: "application/json" } }); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { err: t.slice(0, 300) }; } }
(async () => {
  const rows = [];
  for (let p = 1; p <= 20; p++) {
    const r = await call("/order?limit=50&page=" + p + "&include=payments,status&sort=-id");
    const d = r.data || []; let stop = false;
    for (const o of d) {
      if (String(o.created_at || "") < FROM) { stop = true; continue; }
      for (const x of o.payments || []) {
        if (x.is_expense) continue;
        rows.push({ o: o.id, c: o.created_at, src: o.source_id, st: o.status && o.status.name, m: x.payment_method_id, amt: x.amount, ps: x.status, reg: x.register_id, fisc: !!(x.fiscal_result && x.fiscal_result.fiscal_url), fs: x.fiscal_status });
      }
    }
    if (stop || d.length < 50) break; await sleep(400);
  }
  fs.mkdirSync("_diag", { recursive: true });
  fs.writeFileSync("_diag/keycrm-fiscal.json", JSON.stringify({ at: new Date().toISOString(), from: FROM, rows }, null, 1));
  console.log("rows", rows.length);
})();
