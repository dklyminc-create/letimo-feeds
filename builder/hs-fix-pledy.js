"use strict";
// 11.12.2026 (Дмитро «так»): пледи Talvi власного складу — лишити тільки фото свого кольору (друге — асортимент, Rozetka таке відхиляє)
// і прибрати «(під замовлення)» з назв: плед лежить у бутику.
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const ARTS = ["TALVI-03215-96834", "TALVI-03215-83088", "TALVI-03215-102923", "TALVI-04924-102309"];
async function call(fn, body) { const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 500), http: r.status }; } }
const ua = (v) => (v && typeof v === "object" ? (v.ua || v.uk || "") : String(v || ""));
const clean = (s) => String(s || "").replace(/\s*\((?:під замовлення|под заказ)\)/gi, "").replace(/\s+/g, " ").trim();
(async () => {
  const a = await call("auth", { login: LOGIN, password: PASS }); if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token;
  const ex = await call("catalog/export", { token, expr: { article: ARTS } });
  const ps = (ex.response && ex.response.products) || [];
  const log = { before: ps.map((p) => ({ a: p.article, title: ua(p.title), mod: ua(p.mod_title), h1: ua(p.h1_title), imgs: (p.images || []).length })) };
  const products = ps.map((p) => {
    const imgs = (p.images || []).map((i) => (typeof i === "string" ? i : i.url || i.link || i.src)).filter(Boolean);
    const o = { article: p.article };
    if (imgs.length > 1) o.images = { links: [imgs[0]], override: true };
    const t = ua(p.title), m = ua(p.mod_title), h = ua(p.h1_title);
    if (clean(t) !== t) o.title = { ua: clean(t) };
    if (clean(m) !== m) o.mod_title = { ua: clean(m) };
    if (h && clean(h) !== h) o.h1_title = { ua: clean(h) };
    return o;
  });
  log.sent = products;
  log.import = await call("catalog/import", { token, products });
  await new Promise((r) => setTimeout(r, 15000));
  const af = await call("catalog/export", { token, expr: { article: ARTS } });
  log.after = ((af.response && af.response.products) || []).map((p) => ({ a: p.article, title: ua(p.title), mod: ua(p.mod_title), imgs: (p.images || []).length }));
  console.log("HSLOG " + JSON.stringify(log));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
