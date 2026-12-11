"use strict";
// 11.12.2026: бренд карток сайту (Horoshop catalog/import). Завдання — _diag/hs-set-brand.task.json: [{article, brand}]
// Причина: у боді KidOpt на сайті не було бренду, і фіди Rozetka/Kasta підставляли «MagBaby».
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const T = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "_diag", "hs-set-brand.task.json"), "utf8"));
async function call(fn, body) { const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 500), http: r.status }; } }
(async () => {
  const a = await call("auth", { login: LOGIN, password: PASS }); if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token;
  const imp = await call("catalog/import", { token, products: T.map((x) => ({ article: x.article, brand: x.brand })) });
  await new Promise((r) => setTimeout(r, 10000));
  const after = await call("catalog/export", { token, expr: { article: T.map((x) => x.article) } });
  const log = { import: (imp.response && imp.response.log || []).map((l) => [l.article, (l.info || []).map((i) => i.code + ":" + i.message).join(";")]), after: (after.response && after.response.products || []).map((p) => [p.article, p.brand && p.brand.value]) };
  console.log("HSLOG " + JSON.stringify(log));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
