"use strict";
// 13.12.2026: прочитати картку рожевого флісового костюма LETIMO-053..057 (лише читання) — зразок для сірого
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
async function call(fn, body) { const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 300) }; } }
(async () => {
  const a = await call("auth", { login: LOGIN, password: PASS }); const token = a.response.token;
  const ex = await call("catalog/export", { token, expr: { article: ["LETIMO-053","LETIMO-054","LETIMO-055","LETIMO-056","LETIMO-057"] } });
  for (const p of (ex.response && ex.response.products) || []) {
    const q = { article: p.article, parent_article: p.parent_article, title: p.title, mod_title: p.mod_title, parent: p.parent, price: p.price, color: p.color, rozmir: p.rozmir, brand: p.brand, seo_title: p.seo_title, seo_description: p.seo_description, h1: p.h1_title, mp: p.export_to_marketplace, link: p.link, images: (p.images || []).length, keys: Object.keys(p).join(",") };
    console.log("HSLOG " + JSON.stringify(q));
    if (p.article === "LETIMO-053") console.log("HSLOG desc " + JSON.stringify(p.description));
  }
})().catch((e) => { console.log("помилка " + e.message); process.exitCode = 1; });
