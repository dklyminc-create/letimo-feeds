"use strict";
// 15.12.2026: діагностика — як виглядають наявні дроп-картки Talvi на сайті (Horoshop API catalog/export), щоб новинки додавались так само.
// Лише читання. Лог → _diag/hs-talvi-sample.json
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const ARTS = String(process.env.ARTS || "").split(",").map((s) => s.trim()).filter(Boolean);
async function call(fn, body) {
  const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 500), http: r.status }; }
}
(async () => {
  const a = await call("auth", { login: LOGIN, password: PASS });
  if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token;
  // 15.12.2026: перевірка формату характеристик при імпорті (CH = JSON з полями для кожного артикула)
  let imp = null;
  if (process.env.CH) { const ch = JSON.parse(process.env.CH); imp = await call("catalog/import", { token, products: ARTS.map((x) => Object.assign({ article: x }, ch)) }); await new Promise((r) => setTimeout(r, 8000)); }
  const ex = await call("catalog/export", { token, expr: { article: ARTS } });
  const out = { at: new Date().toISOString(), arts: ARTS, imp, status: ex.status, products: ex.response && ex.response.products };
  // батьківські картки
  const par = [...new Set((out.products || []).map((p) => p.parent_article).filter(Boolean))].filter((x) => !ARTS.includes(x));
  if (par.length) { const e2 = await call("catalog/export", { token, expr: { article: par } }); out.parents = e2.response && e2.response.products; }
  fs.mkdirSync(path.join(__dirname, "..", "_diag"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "hs-talvi-sample.json"), JSON.stringify(out, null, 1));
  console.log("товарів: " + ((out.products || []).length) + ", батьківських: " + ((out.parents || []).length));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
