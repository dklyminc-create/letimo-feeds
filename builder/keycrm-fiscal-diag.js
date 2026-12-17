"use strict";
// Діагностика (лише читання): повні дані замовлень для порівняння фіскалізації.
const fs = require("fs");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const IDS = (process.env.IDS || "391,392,393").split(",");
const API = "https://openapi.keycrm.app/v1";
async function call(u) { const r = await fetch(API + u, { headers: { Authorization: "Bearer " + KEY, Accept: "application/json" } }); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { err: t.slice(0, 300) }; } }
(async () => {
  const out = { at: new Date().toISOString(), orders: {} };
  for (const id of IDS) {
    const o = await call("/order/" + id + "?include=products,payments,status,custom_fields,tags,manager,shipping,buyer,assigned");
    if (o.buyer) { o.buyer = { id: o.buyer.id }; }
    if (o.shipping) { o.shipping = { delivery_service_id: o.shipping.delivery_service_id, shipping_status: o.shipping.shipping_status, shipping_date_actual: o.shipping.shipping_date_actual }; }
    out.orders[id] = o;
  }
  const pm = await call("/payment-method?limit=50");
  out.payment_methods = pm.data || pm;
  const st = await call("/order/status?limit=50");
  out.statuses = (st.data || []).map((s) => [s.id, s.name, s.group_id]);
  fs.mkdirSync("_diag", { recursive: true });
  fs.writeFileSync("_diag/keycrm-fiscal.json", JSON.stringify(out, null, 1));
  console.log("ok");
})();
