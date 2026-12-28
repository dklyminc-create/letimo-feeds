"use strict";
// 28.12.2026 (Дмитро: «а на Rozetka?»): де на Rozetka стоять дорослі моделі Talvi і сукні/комплекти (лише читання)
const fs = require("fs"); const sl = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => { const A = JSON.parse(fs.readFileSync("_data/kasta-move.json", "utf8")); let t = process.env.ROZETKA_API_TOKEN;
  if (!t) { const r = await fetch("https://api-seller.rozetka.com.ua/sites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: process.env.ROZETKA_LOGIN, password: Buffer.from(process.env.ROZETKA_PASSWORD || "").toString("base64") }) }); t = ((await r.json()).content || {}).access_token; }
  const H = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" }; let shown = 0;
  const walk = async (u, tag) => { let pages = 1; for (let p = 1; p <= pages && p <= 400; p++) { let r; for (let a = 0; a < 5; a++) { r = await fetch("https://api-seller.rozetka.com.ua/" + u + "?page=" + p + "&pageSize=100&per-page=100", { headers: H }); if (r.status === 200) break; await sl(3000 * (a + 1)); }
      if (r.status !== 200) { console.log("RK " + tag + " HTTP " + r.status + " стор. " + p); break; } const c = (await r.json()).content || {}; const it = c.items || []; pages = ((c._meta || {}).pageCount) || pages;
      for (const i of it) { const ids = [i.price_offer_id, i.offer_id, i.external_id, i.vendor_code, i.article].map(String); const id = ids.find((x) => A[x]); if (!id) continue; if (shown++ < 2) console.log("RK SAMPLE " + JSON.stringify(i).slice(0, 1800));
        const cat = i.catalog_category || i.category || i.market_category || {}; console.log("RK R " + JSON.stringify([tag, id, A[id], i.rz_item_id || i.item_id || i.id, i.url || i.rz_url || "", cat.id || i.catalog_id || i.category_id || "", cat.name || cat.title || i.catalog_name || "", i.available, i.status || i.upload_status || ""])); }
      await sl(120); } console.log("RK " + tag + " сторінок " + pages); };
  await walk("goods/all", "goods"); console.log("RK кінець"); })();
