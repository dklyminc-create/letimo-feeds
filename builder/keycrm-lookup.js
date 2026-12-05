"use strict";
// Довідка KeyCRM (лише читання): джерела, статуси, способи оплати, склади і товари ДоРечі (DR-) із залишком.
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const B = "https://openapi.keycrm.app/v1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(p) {
  for (let a = 0; a < 4; a++) {
    const r = await fetch(B + p, { headers: { Authorization: "Bearer " + KEY, Accept: "application/json" } });
    if (r.status === 429) { await sleep(4000 * (a + 1)); continue; }
    if (!r.ok) return { err: r.status, body: (await r.text()).slice(0, 300) };
    return r.json();
  }
}
(async () => {
  for (const p of (process.env.REF ? ["/order/source?limit=50", "/order/status?limit=50", "/order/payment-method?limit=50"] : [])) {
    const j = await get(p);
    console.log("== " + p);
    (j.data || [j]).forEach((x) => console.log("  " + JSON.stringify(x).slice(0, 200)));
  }
  const q = String(process.env.Q || "DR-");
  let page = 1, last = 1;
  console.log("== offers " + q);
  do {
    const j = await get("/offers?limit=50&include=product&page=" + page);
    last = j.last_page || 1;
    (j.data || []).forEach((o) => {
      const sku = String(o.sku || "");
      const nm = (o.product && o.product.name) || "";
      if (new RegExp(q, "i").test(sku + " " + nm)) console.log("  " + o.id + " | " + sku + " | " + nm + " | " + JSON.stringify(o.properties || []).slice(0, 120) + " | ціна " + o.price + " | закуп " + o.purchased_price + " | к-сть " + o.quantity + " | резерв " + o.in_reserve);
    });
    page++;
  } while (page <= last);
})();
