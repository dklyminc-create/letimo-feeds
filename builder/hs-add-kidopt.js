"use strict";
// 11.12.2026 (Дмитро прислав фото, підтвердив відповідність): боді KidOpt власного складу (накл. №30273) на letimo.com.ua.
// Артикули = артикули KeyCRM (наявність далі веде site-own-presence.js). Ціни з KeyCRM. Фото — з img/kidopt у репозиторії.
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const IMG = "https://raw.githubusercontent.com/dklyminc-create/letimo-feeds/main/img/kidopt/";
const MP = "Facebook Feed;Google Feed for Merchant Center";
const tail = `<p>В наявності в бутику LETIMO у Володимирі, відправка Новою Поштою та Укрпоштою по всій Україні, обмін 14 днів.</p>`;
const P = [];
function add(o) {
  P.push({
    article: o.article, parent_article: o.parent || o.article, title: { ua: o.title }, mod_title: { ua: o.mod }, parent: { id: 1130 },
    price: o.price, currency: "UAH", presence: "В наявності", display_in_showcase: 1, h1_title: { ua: o.mod },
    description: { ua: o.desc + tail }, seo_title: { ua: o.mod + " — купити | LETIMO" }, seo_description: { ua: o.seo },
    color: o.color, ...(o.size ? { rozmir: o.size } : {}), condition: "Новий", export_to_marketplace: MP,
    images: { links: [IMG + o.img], override: true },
  });
}
const vedDesc = `<p><strong>Боді з довгим рукавом і веселим ведмедиком, який ласує медом.</strong></p><p>Бавовняне боді Findik з яскравим принтом ведмедика з горщиком меду. Широкий виріз-конверт на плечах — боді легко вдягати через голову, а кнопки знизу дозволяють швидко перевдягнути малюка.</p><ul><li><strong>Фасон:</strong> довгий рукав, виріз-конверт</li><li><strong>Застібка:</strong> кнопки між ніжками</li><li><strong>Вік:</strong> 3–18 міс</li></ul>`;
const vedT = "Боді з довгим рукавом Findik «Ведмедик» для малюка, 3–18 міс";
add({ article: "KO-2100000278855", parent: "KO-2100000278855", title: vedT, mod: "Боді з довгим рукавом Findik «Ведмедик», рожеве, 3–18 міс", price: 202, color: "Рожевий", size: "3–18 міс", img: "bodi-vedmedyk-rozh.jpg", desc: vedDesc, seo: "Рожеве боді з довгим рукавом і принтом ведмедика Findik, 3–18 міс. Кнопки знизу, виріз-конверт. Доставка по Україні." });
add({ article: "KO-2100000509737", parent: "KO-2100000278855", title: vedT, mod: "Боді з довгим рукавом Findik «Ведмедик», бежеве, 3–18 міс", price: 202, color: "Бежевий", size: "3–18 міс", img: "bodi-vedmedyk-bezh.jpg", desc: vedDesc, seo: "Бежеве боді з довгим рукавом і принтом ведмедика Findik, 3–18 міс. Кнопки знизу, виріз-конверт. Доставка по Україні." });
add({ article: "KO-2100000391028", title: "Боді з довгим рукавом Findik «One» для малюка, персикове, 3–18 міс", mod: "Боді з довгим рукавом Findik «One», персикове, 3–18 міс", price: 198, color: "Персиковий", size: "3–18 міс", img: "bodi-one-persyk.jpg", desc: `<p><strong>Ніжне боді з написом «One» — для першого дня народження або щоденних фото.</strong></p><p>Бавовняне боді Findik персикового кольору з написом «One» і сердечком. Виріз-конверт на плечах і кнопки знизу — вдягати й перевдягати легко.</p><ul><li><strong>Фасон:</strong> довгий рукав, виріз-конверт</li><li><strong>Застібка:</strong> кнопки між ніжками</li><li><strong>Вік:</strong> 3–18 міс</li></ul>`, seo: "Персикове боді з довгим рукавом і написом «One» Findik, 3–18 міс. Для фотосесії на перший рік. Доставка по Україні." });
add({ article: "KO-2100000469192", title: "Боді з довгим рукавом і горлом однотонне, коричневе, 6–24 міс", mod: "Боді з довгим рукавом і горлом однотонне, коричневе, 6–24 міс", price: 312, color: "Коричневий", size: "6–24 міс", img: "bodi-odnotonnyi-korych.jpg", desc: `<p><strong>Базове тепле боді з горлом — під светр, комбінезон чи просто на кожен день.</strong></p><p>Однотонне боді коричневого відтінку з високим коміром-гольфом і манжетами на рукавах. Кнопки на плечі допомагають легко вдягти боді через голову, а кнопки знизу — швидко перевдягнути малюка.</p><ul><li><strong>Фасон:</strong> довгий рукав, комір-гольф, манжети</li><li><strong>Застібка:</strong> кнопки на плечі та між ніжками</li><li><strong>Вік:</strong> 6–24 міс</li></ul>`, seo: "Коричневе однотонне боді з горлом і довгим рукавом, 6–24 міс. Кнопки на плечі й знизу. Доставка по Україні." });
add({ article: "KO-2100000509843", title: "Боді з довгим рукавом і горлом однотонне, гірчичне", mod: "Боді з довгим рукавом і горлом однотонне, гірчичне", price: 234, color: "Гірчичний", img: "bodi-hirchychnyi.jpg", desc: `<p><strong>Яскраве базове боді з горлом гірчичного кольору — тепло й стильно щодня.</strong></p><p>Однотонне боді з високим коміром-гольфом і довгим рукавом. Кнопки на плечі допомагають легко вдягти боді через голову, а кнопки знизу — швидко перевдягнути малюка.</p><ul><li><strong>Фасон:</strong> довгий рукав, комір-гольф</li><li><strong>Застібка:</strong> кнопки на плечі та між ніжками</li></ul>`, seo: "Гірчичне однотонне боді з горлом і довгим рукавом для малюка. Кнопки на плечі й знизу. Доставка по Україні." });
async function call(fn, body) {
  const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 500), http: r.status }; }
}
(async () => {
  const log = { at: new Date().toISOString() };
  for (const p of P) { const u = p.images.links[0]; let ok = false; for (let i = 0; i < 12 && !ok; i++) { const r = await fetch(u).catch(() => null); ok = !!(r && r.status === 200); if (!ok) await new Promise((s) => setTimeout(s, 10000)); } if (!ok) throw new Error("фото недоступне: " + u); }
  const a = await call("auth", { login: LOGIN, password: PASS }); if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token, arts = P.map((p) => p.article);
  const ex = await call("catalog/export", { token, expr: { article: arts } });
  log.before = ex.response && ex.response.products ? ex.response.products.map((p) => p.article) : ex;
  const todo = P.filter((p) => !(Array.isArray(log.before) && log.before.includes(p.article)));
  if (todo.length) { log.import = await call("catalog/import", { token, products: todo }); await new Promise((r) => setTimeout(r, 20000)); }
  const after = await call("catalog/export", { token, expr: { article: arts } });
  log.after = after.response && after.response.products ? after.response.products.map((p) => ({ article: p.article, parent_article: p.parent_article, price: p.price, presence: p.presence && p.presence.value && p.presence.value.ua, parent: p.parent && p.parent.value, images: (p.images || []).length, link: p.link })) : after;
  console.log("HSLOG " + JSON.stringify(log));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
