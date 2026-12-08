"use strict";
// Діагностика (лише читання): пошук товарів у KeyCRM за словом у назві + залишки. → _diag/keycrm-find.json
const fs = require("fs"), path = require("path");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim(), Q = (fs.readFileSync(path.join(__dirname, "..", "_diag", "keycrm-find.run"), "utf8").split("\n")[1] || "").trim();
const H = { Authorization: "Bearer " + KEY, Accept: "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const out = { at: new Date().toISOString(), q: Q, offers: [] };
  for (let page = 1; page < 60; page++) {
    const r = await fetch("https://openapi.keycrm.app/v1/offers?include=product&limit=50&page=" + page, { headers: H }); const j = await r.json();
    (j.data || []).forEach((o) => { const nm = (o.product && o.product.name) || ""; if (nm.toLowerCase().includes(Q.toLowerCase())) out.offers.push({ sku: o.sku, name: nm, props: (o.properties || []).map((p) => p.value).join(", "), qty: o.quantity, reserve: o.in_reserve, price: o.price }); });
    if (!j.next_page_url) break; await sleep(700);
  }
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "keycrm-find.json"), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out).slice(0, 2000));
})();
