"use strict";
// 01.12.2026 діагностика (лише читання): останні замовлення Rozetka — Seller API + KeyCRM. Без ПІБ/телефонів покупців.
const fs = require("fs"), path = require("path");
const API = "https://api-seller.rozetka.com.ua";
const TOKEN = String(process.env.ROZETKA_API_TOKEN || "").trim(), LOGIN = String(process.env.ROZETKA_LOGIN || "").trim(), PASS = String(process.env.ROZETKA_PASSWORD || "").trim();
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
async function rz(m, u, t, b) { const r = await fetch(API + u, { method: m, headers: { "Content-Type": "application/json", "Content-Language": "uk", ...(t ? { Authorization: "Bearer " + t } : {}) }, body: b ? JSON.stringify(b) : undefined }); return r.json().catch(() => ({ status: r.status })); }
async function token() { if (TOKEN) return TOKEN; const j = await rz("POST", "/sites", null, { username: LOGIN, password: Buffer.from(PASS).toString("base64") }); return j && j.content && j.content.access_token; }
const strip = (o) => { if (Array.isArray(o)) return o.map(strip); if (o && typeof o === "object") { const r = {}; for (const k of Object.keys(o)) { if (/^(user|recipient|recipient_phone|user_phone|phone|email|first_name|last_name|second_name|full_name|contact|buyer|client|address|city|place_street|place_house|place_flat)$/i.test(k)) continue; r[k] = strip(o[k]); } return r; } return o; };
(async () => {
  const out = { at: new Date().toISOString() };
  try {
    const t = await token();
    const j = await rz("GET", "/orders/search?expand=purchases,delivery,status_data,payment,payment_type,total_quantity&sort=-created&page=1&per_page=5", t);
    out.rozetka = strip(j);
  } catch (e) { out.rozetkaErr = e.message; }
  if (KEY) {
    try {
      const r = await fetch("https://openapi.keycrm.app/v1/order?include=products.offer,source,payments,shipping&sort=-id&limit=15", { headers: { Authorization: "Bearer " + KEY, Accept: "application/json" } });
      const j = await r.json();
      out.keycrm = strip((j.data || []).filter((o) => /rozetka|розетк/i.test(JSON.stringify(o.source || {})) ).slice(0, 5));
      out.keycrmSources = (j.data || []).map((o) => [o.id, o.created_at, o.source && o.source.name, o.grand_total]);
    } catch (e) { out.keycrmErr = e.message; }
  }
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "rz-last-order.json"), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out).slice(0, 3000));
})();
