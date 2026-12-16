"use strict";
// Аудит категорій Prom (лише читання, 16.12.2026): усі товари кабінету через Prom API → sku, назва, категорія Prom, наявність.
// Вихід: _data/prom-cats.json (компактно) — далі звірка «тип товару з назви ↔ категорія» (builder/prom-cat-check.js).
const fs = require("fs");
const TOKEN = String(process.env.PROM_API_TOKEN || "").trim();
const API = "https://my.prom.ua/api/v1";
const H = { Authorization: "Bearer " + TOKEN, Accept: "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const rows = []; let last = null, pages = 0, sampleKeys = null, sampleCat = null;
  for (;;) {
    const u = API + "/products/list?limit=100" + (last ? "&last_id=" + last : "");
    let r, j;
    for (let a = 0; a < 4; a++) { r = await fetch(u, { headers: H }); if (r.status === 200) break; await sleep(3000 * (a + 1)); }
    if (r.status !== 200) { console.log("HTTP " + r.status + " " + (await r.text()).slice(0, 200)); break; }
    j = await r.json(); const ps = j.products || [];
    if (!sampleKeys && ps[0]) { sampleKeys = Object.keys(ps[0]); sampleCat = { category: ps[0].category, group: ps[0].group }; }
    for (const p of ps) rows.push([p.id, p.external_id || "", p.sku || "", p.name_multilang ? (p.name_multilang.uk || p.name) : p.name, p.category ? p.category.id : null, p.category ? p.category.caption : null, p.presence, p.status, p.group ? p.group.name : null]);
    pages++; if (ps.length < 100) break; last = ps[ps.length - 1].id; await sleep(250);
  }
  fs.mkdirSync("_data", { recursive: true });
  fs.writeFileSync("_data/prom-cats.json", JSON.stringify({ at: new Date().toISOString(), cols: ["id", "external_id", "sku", "name", "cat_id", "cat", "presence", "status", "group"], sampleKeys, sampleCat, rows }));
  console.log("PCA: товарів " + rows.length + ", сторінок " + pages + "; поля: " + (sampleKeys || []).join(",") + "; приклад категорії: " + JSON.stringify(sampleCat));
})().catch((e) => console.log("PCA: " + e.message));
