"use strict";
// 11.12.2026 (Дмитро: «все вистав, всі кольори, всі розміри»): боді KidOpt «Гноми + потяг» власного складу (накл. KidOpt №30273)
// на letimo.com.ua через Horoshop API catalog/import (механіка як hs-add-newyear.js). Артикули = артикули KeyCRM,
// тож наявність далі веде site-own-presence.js. Ціна 340 (KeyCRM). Фото — окреме фото кожного кольору з talvi-ukraine.com
// (товар 7847, перевірено візуально 11.12.2026) + деталь і фото на дитині. Лог → _diag/hs-add-pliushyk.json
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const MP = "Facebook Feed;Google Feed for Merchant Center";
const IMG1 = "https://d8j0ntlcm91z4.cloudfront.net/user_3L25UGJgYE0Ow5V3oAWDkwqiEds/hf_20261211_130735_4553a6d8-ec55-41f7-8724-803a22c3cde7.png"; // фото бутика, оброблене в Higgsfield (Seedream 5.5), звірено з оригіналом 11.12.2026
const TITLE = "Новорічне боді для малюка з довгим рукавом і горлом «Гноми + потяг», червоне, 3–24 міс";
const desc = `<p><strong>Святкове червоне боді, в якому малюк — головна прикраса новорічного вечора.</strong></p>
<p>Боді з довгим рукавом і високим коміром-гольфом прикрашене принтом: веселі гноми їдуть на червоному паровозику з сердечками й подарунками. Кнопки на плечі допомагають легко вдягнути боді через голову, а кнопки знизу — швидко перевдягнути малюка.</p>
<ul><li><strong>Колір:</strong> червоний</li><li><strong>Фасон:</strong> довгий рукав, комір-гольф</li><li><strong>Застібка:</strong> кнопки на плечі та між ніжками</li><li><strong>Вік:</strong> 3–24 міс</li><li><strong>Привід:</strong> Новий рік, Різдво, святкова фотосесія</li></ul>
<p>В наявності в бутику LETIMO у Володимирі, відправка Новою Поштою та Укрпоштою по всій Україні, обмін 14 днів.</p>`;
const products = [{
  article: "KO-2100000472024", title: { ua: TITLE }, mod_title: { ua: TITLE }, parent: { id: 1130 },
  price: 288, currency: "UAH", presence: "В наявності", display_in_showcase: 1, h1_title: { ua: TITLE },
  description: { ua: desc },
  seo_title: { ua: "Новорічне боді для малюка «Гноми + потяг», червоне, 3–24 міс — купити | LETIMO" },
  seo_description: { ua: "Червоне новорічне боді з довгим рукавом і горлом, принт гноми на паровозику. Кнопки на плечі й знизу. 3–24 міс. Доставка по Україні, обмін 14 днів." },
  color: "Червоний", rozmir: "3–24 міс", condition: "Новий", export_to_marketplace: MP,
  images: { links: [IMG1], override: true },
}];
async function call(fn, body) {
  const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 500), http: r.status }; }
}
(async () => {
  const log = { at: new Date().toISOString(), count: products.length };
  const a = await call("auth", { login: LOGIN, password: PASS });
  if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token, arts = products.map((p) => p.article);
  const ex = await call("catalog/export", { token, expr: { article: arts } });
  log.before = ex.response && ex.response.products ? ex.response.products.map((p) => p.article) : ex;
  if (Array.isArray(log.before) && log.before.length) log.stop = "артикули вже є — нічого не роблю";
  else { log.import = await call("catalog/import", { token, products }); await new Promise((r) => setTimeout(r, 25000)); }
  const after = await call("catalog/export", { token, expr: { article: arts } });
  log.after = after.response && after.response.products ? after.response.products.map((p) => ({ article: p.article, parent_article: p.parent_article, mod_title: p.mod_title, price: p.price, presence: p.presence, parent: p.parent, rozmir: p.rozmir, color: p.color, images: (p.images || []).length, link: p.link || p.url })) : after;
  fs.mkdirSync(path.join(__dirname, "..", "_diag"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "hs-add-gnomy.json"), JSON.stringify(log, null, 1));
  console.log(JSON.stringify(log).slice(0, 3000));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
