"use strict";
// 19.12.2026: разова зміна цін на сайті letimo.com.ua за списком _diag/hs-price-set.json { "артикул": ціна }.
// Перед записом читає поточні ціни (знімок для відкату) → _diag/hs-price-set-result.json; після запису перечитує й звіряє.
const fs = require("fs");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(fn, body) {
  for (let a = 0; a < 3; a++) {
    const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const t = await r.text();
    try { return JSON.parse(t); } catch (e) { if (a === 2) throw new Error(fn + " HTTP " + r.status); await sleep(3000); }
  }
}
(async () => {
  const want = JSON.parse(fs.readFileSync("_diag/hs-price-set.json", "utf8"));
  const arts = Object.keys(want);
  let auth = null;
  for (let a = 0; a < 6; a++) { // Horoshop після ліміту запитів якийсь час відповідає 403 — чекаємо
    try { auth = await call("auth", { login: LOGIN, password: PASS }); if (auth.status === "OK") break; } catch (e) { console.log("auth: " + e.message + ", повтор " + (a + 1)); }
    await sleep(60000);
  }
  if (!auth || auth.status !== "OK") throw new Error("auth " + (auth && auth.status));
  const token = auth.response.token;
  const read = async () => {
    const j = await call("catalog/export", { token, expr: { article: arts }, limit: 500 });
    if (j.status !== "OK") throw new Error("export " + j.status + " " + JSON.stringify(j.response || {}).slice(0, 200));
    const m = {}; (j.response.products || []).forEach((p) => { m[String(p.article).trim()] = Number(p.price) || 0; }); return m;
  };
  const before = await read();
  const products = arts.filter((a) => before[a] !== undefined).map((a) => ({ article: a, price: want[a] }));
  const imp = await call("catalog/import", { token, products });
  await sleep(5000);
  const after = await read();
  const res = { at: new Date().toISOString(), import: imp.status, rows: arts.map((a) => ({ article: a, before: before[a], want: want[a], after: after[a], ok: after[a] === want[a] })) };
  fs.writeFileSync("_diag/hs-price-set-result.json", JSON.stringify(res, null, 1));
  res.rows.forEach((r) => console.log("Ціна " + r.article + ": " + r.before + " → " + r.after + (r.ok ? " OK" : " НЕ ЗБІГАЄТЬСЯ (треба " + r.want + ")")));
  if (res.rows.some((r) => !r.ok)) process.exitCode = 1;
})().catch((e) => { console.log("Помилка: " + e.message); process.exitCode = 1; });
