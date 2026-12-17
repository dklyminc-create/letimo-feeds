"use strict";
// Діагностика (лише читання): замовлення KeyCRM за період — оплати, фіскалізація, статуси.
const fs = require("fs");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const FROM = process.env.FROM || "2026-12-16";
const API = "https://openapi.keycrm.app/v1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(u) { const r = await fetch(API + u, { headers: { Authorization: "Bearer " + KEY, Accept: "application/json" } }); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { err: t.slice(0, 200) }; } }
(async () => {
  const out = [];
  for (let p = 1; p <= 6; p++) {
    const r = await call("/order?limit=50&page=" + p + "&include=products,payments,status,custom_fields,tags&sort=-id");
    const d = r.data || []; let stop = false;
    for (const o of d) {
      if (String(o.created_at || "") < FROM) { stop = true; continue; }
      out.push({ id: o.id, ext: o.source_uuid, created: o.created_at, source: o.source_id, total: o.grand_total, paid: o.payments_total, status: o.status && o.status.name,
        tags: (o.tags || []).map((t) => t.name), custom: o.custom_fields,
        payments: (o.payments || []).map((x) => ({ id: x.id, method: x.payment_method, amount: x.amount, status: x.status, fiscal: x.fiscal_result || x.fiscal_receipt || x.fiscalization || null, keys: Object.keys(x).filter((k) => /fisc|check|receipt/i.test(k)) })),
        okeys: Object.keys(o).filter((k) => /fisc|check|receipt/i.test(k)),
        items: (o.products || []).map((x) => (x.sku || "") + " " + (x.name || "") + " ×" + x.quantity + " " + x.price_sold) });
    }
    if (stop || d.length < 50) break; await sleep(400);
  }
  const src = await call("/order/source?limit=50");
  fs.mkdirSync("_diag", { recursive: true });
  fs.writeFileSync("_diag/keycrm-fiscal.json", JSON.stringify({ at: new Date().toISOString(), from: FROM, sources: (src.data || []).map((s) => [s.id, s.name]), orders: out }, null, 1));
  console.log("orders", out.length);
})();
