"use strict";
// Діагностика (лише читання): замовлення KeyCRM за період — джерело, сума, UTM, товари. Для перевірки конверсій реклами.
const fs = require("fs");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const FROM = process.env.FROM || "2026-12-13";
const API = "https://openapi.keycrm.app/v1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(u) { const r = await fetch(API + u, { headers: { Authorization: "Bearer " + KEY, Accept: "application/json" } }); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { err: t.slice(0, 200) }; } }
(async () => {
  const out = [];
  for (let p = 1; p <= 6; p++) {
    const r = await call("/order?limit=50&page=" + p + "&include=products,marketing,status&sort=-id");
    const d = r.data || []; let stop = false;
    for (const o of d) {
      if (String(o.created_at || "") < FROM) { stop = true; continue; }
      out.push({ id: o.id, created: o.created_at, source: o.source_id, total: o.grand_total, status: o.status && o.status.name,
        utm: o.marketing ? [o.marketing.utm_source, o.marketing.utm_medium, o.marketing.utm_campaign].filter(Boolean).join("/") : "",
        items: (o.products || []).map((x) => (x.sku || "") + " ×" + x.quantity + " " + x.price_sold).join("; ") });
    }
    if (stop || d.length < 50) break; await sleep(400);
  }
  const src = await call("/order/source?limit=50");
  fs.mkdirSync("_diag", { recursive: true });
  fs.writeFileSync("_diag/keycrm-orders.json", JSON.stringify({ at: new Date().toISOString(), from: FROM, sources: (src.data || []).map((s) => [s.id, s.name]), orders: out }, null, 1));
  console.log("orders", out.length);
})();
