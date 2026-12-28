"use strict";
// 28.12.2026 (Дмитро «так»): чому позиції Talvi не пройшли модерацію Rozetka (лише читання)
const fs = require("fs"); const sl = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => { const A = JSON.parse(fs.readFileSync("_data/kasta-move.json", "utf8")); let t = process.env.ROZETKA_API_TOKEN;
  if (!t) { const r = await fetch("https://api-seller.rozetka.com.ua/sites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: process.env.ROZETKA_LOGIN, password: Buffer.from(process.env.ROZETKA_PASSWORD || "").toString("base64") }) }); t = ((await r.json()).content || {}).access_token; }
  const H = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" }; let pages = 1, shown = 0; const all = {};
  for (let p = 1; p <= pages && p <= 400; p++) { let r; for (let a = 0; a < 5; a++) { r = await fetch("https://api-seller.rozetka.com.ua/goods/all?page=" + p + "&pageSize=100&per-page=100", { headers: H }); if (r.status === 200) break; await sl(3000 * (a + 1)); }
    if (r.status !== 200) { console.log("RK HTTP " + r.status); break; } const c = (await r.json()).content || {}; pages = (c._meta || {}).pageCount || pages;
    for (const i of c.items || []) { const v = (i.rz_producer || {}).title || i.price_producer_name; const why = [i.error_type, i.error_reason, JSON.stringify(i.blocked_reason), (i.moderation_status || ""), JSON.stringify((i.changes || {}).reasons)].join("|").slice(0, 260); const k = v + " || " + i.upload_status_title + " || " + why; if (/Не пройш/.test(i.upload_status_title || "")) all[k] = (all[k] || 0) + 1;
      const id = String(i.price_offer_id); if (!A[id] || !/Не пройш/.test(i.upload_status_title || "")) continue; if (shown++ < 2) console.log("RK SAMPLE " + JSON.stringify(i).slice(900, 3600)); console.log("RK R " + JSON.stringify([id, A[id], i.rz_item_id, i.rz_status, i.rz_sell_status, why])); } await sl(120); }
  Object.entries(all).sort((a, b) => b[1] - a[1]).slice(0, 25).forEach(([k, n]) => console.log("RK ALL " + n + " " + k)); console.log("RK кінець"); })();
