"use strict";
// 11.12.2026 (Дмитро: фото → Higgsfield → на сайт): новий колір моделі LETIMO як модифікації ІСНУЮЧОЇ картки на letimo.com.ua.
// Береться модифікація-зразок (інший колір тієї ж моделі): parent_article, розділ, назва, опис, SEO — копіюються,
// колір у назвах замінюється. Артикули/ціни — з KeyCRM. Фото — оброблене в Higgsfield і звірене з оригіналом.
// Завдання — _diag/hs-add-letimo-color.task.json: { sample, fromColor, toColor, toColorTitle, image, items:[{article, size, price}] }
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const T = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "_diag", "hs-add-letimo-color.task.json"), "utf8"));
async function call(fn, body) {
  const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 500), http: r.status }; }
}
const ua = (v) => (v && typeof v === "object" ? (v.ua || v.uk || "") : String(v || ""));
const rc = (s) => String(s || "").split(T.fromColor).join(T.toColor);
(async () => {
  const log = { at: new Date().toISOString(), task: T };
  const a = await call("auth", { login: LOGIN, password: PASS });
  if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token;
  const sx = await call("catalog/export", { token, expr: { article: [T.sample] } });
  const s = sx.response && sx.response.products && sx.response.products[0];
  if (!s) throw new Error("зразок не знайдено: " + JSON.stringify(sx).slice(0, 300));
  log.sample = { article: s.article, parent_article: s.parent_article, title: s.title, mod_title: s.mod_title, parent: s.parent, rozmir: s.rozmir, color: s.color, price: s.price, export_to_marketplace: s.export_to_marketplace, brand: s.brand };
  const arts = T.items.map((i) => i.article);
  const ex = await call("catalog/export", { token, expr: { article: arts } });
  log.before = ex.response && ex.response.products ? ex.response.products.map((p) => p.article) : ex;
  if (Array.isArray(log.before) && log.before.length) { log.stop = "артикули вже є — нічого не роблю"; }
  else {
    const mp = Array.isArray(s.export_to_marketplace) ? s.export_to_marketplace.map((x) => ua(x.value || x)).filter(Boolean).join(";") : ua(s.export_to_marketplace);
    const products = T.items.map((i) => ({
      article: i.article, parent_article: s.parent_article || s.article,
      title: { ua: ua(s.title) }, mod_title: { ua: rc(ua(s.mod_title)).replace(/\d{2,3}\s*см/, i.size + " см") },
      parent: { id: s.parent && s.parent.id }, price: i.price, currency: "UAH", presence: "В наявності", display_in_showcase: 1,
      color: T.toColorTitle, rozmir: String(ua(s.rozmir && s.rozmir.value)).replace(/\d{2,3}/, i.size), condition: "Новий",
      brand: "LETIMO", export_to_marketplace: mp || "Facebook Feed;Google Feed for Merchant Center",
      images: { links: [T.image], override: true },
    }));
    log.sent = products.map((p) => ({ article: p.article, mod_title: p.mod_title.ua, rozmir: p.rozmir, price: p.price }));
    log.import = await call("catalog/import", { token, products });
    await new Promise((r) => setTimeout(r, 20000));
  }
  const after = await call("catalog/export", { token, expr: { article: arts } });
  log.after = after.response && after.response.products ? after.response.products.map((p) => ({ article: p.article, parent_article: p.parent_article, mod_title: ua(p.mod_title), price: p.price, presence: ua(p.presence && p.presence.value), parent: p.parent && p.parent.value, rozmir: ua(p.rozmir && p.rozmir.value), color: ua(p.color && p.color.value), images: (p.images || []).length, link: p.link })) : after;
  console.log("HSLOG " + JSON.stringify(log));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
