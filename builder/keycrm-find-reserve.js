"use strict";
// 11.12.2026: лише читання — які замовлення KeyCRM містять SKU (Q) і в якому вони статусі. → _diag/keycrm-find-reserve.json
const fs = require("fs"), path = require("path");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const B = "https://openapi.keycrm.app/v1";
const Q = String(process.env.Q || "ABD0176R-NAVY-27");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(p) {
  for (let a = 0; a < 4; a++) {
    const r = await fetch(B + p, { headers: { Authorization: "Bearer " + KEY, Accept: "application/json" } });
    if (r.status === 429) { await sleep(4000 * (a + 1)); continue; }
    if (!r.ok) return { err: r.status, body: (await r.text()).slice(0, 300) };
    await sleep(1100); return r.json();
  }
}
(async () => {
  const out = { at: new Date().toISOString(), q: Q, orders: [] };
  const st = await get("/order/status?limit=50"); const sn = {}; (st.data || []).forEach((s) => { sn[s.id] = s.name; });
  let page = 1, last = 1;
  do {
    const j = await get("/order?limit=50&include=products.offer&sort=-id&page=" + page);
    last = Math.min(j.last_page || 1, 10);
    (j.data || []).forEach((o) => {
      const ps = (o.products || []).filter((p) => ((p.offer && p.offer.sku) || p.sku || "") === Q);
      if (ps.length) out.orders.push({ id: o.id, source_uuid: o.source_uuid, source_id: o.source_id, status: o.status_id + " " + (sn[o.status_id] || ""), created: o.created_at, products: ps.map((p) => ({ name: p.name, qty: p.quantity, price: p.price_sold || p.price })) });
    });
    page++;
  } while (page <= last);
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "keycrm-find-reserve.json"), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
