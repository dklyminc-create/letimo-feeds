"use strict";
// 10.12.2026 (Дмитро: «давай додавай»): новорічні піжами (арт. 59790, 59721, 59793 — один принт) і комплект «Мій перший Новий рік»
// на letimo.com.ua через Horoshop API catalog/import (та сама механіка, що hs-add-handmade.js). Артикули = артикули KeyCRM,
// тож наявність далі веде site-own-presence.js. Ціни — з KeyCRM. Лише розміри, що є в бутику. Лог → _diag/hs-add-newyear.json
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const IMG = "https://dklyminc-create.github.io/letimo-feeds/img/newyear/";
const MP = "Facebook Feed;Google Feed for Merchant Center";
const pjDesc = (range) => `<p><strong>Справжня новорічна піжама — для ранку, коли під ялинкою чекають подарунки.</strong></p><p>Яскраво-червона дитяча піжама з казковим принтом: сани Санти, північні олені, засніжені будиночки й сніжинки. У ній малюк виглядає святково і на сімейних фото, і на ранковому відкритті подарунків.</p><h2>Чому її обирають</h2><ul><li><strong>Класичний крій</strong> — сорочка на ґудзиках з відкладним комірцем і білим кантом, як у дорослих.</li><li><strong>Штани на манжетах</strong> — не задираються під час сну та ігор.</li><li><strong>Трикотаж</strong> — м'який і приємний до тіла.</li><li><strong>Унісекс</strong> — пасує і хлопчикам, і дівчаткам; можна вдягнути братика й сестричку однаково.</li><li><strong>Ідеальний подарунок</strong> на Миколая, Різдво і Новий рік.</li></ul><p><strong>Розміри:</strong> ${range}. Колір — червоний.</p><p>Доставка Новою Поштою по Україні, обмін протягом 14 днів. Самовивіз — бутик LETIMO, м. Володимир, вул. Роксолани, 3.</p>`;
const PJ = [
  { art: "59790", price: 655, range: "9–24 міс", sizes: [["PJ-59790-9", "9 міс"], ["PJ-59790-12", "12 міс"], ["PJ-59790-24", "24 міс"]] },
  { art: "59721", price: 711, range: "2–5 років", sizes: [["PJ-59721-4", "4 роки"], ["PJ-59721-5", "5 років"]] },
  { art: "59793", price: 821, range: "3–6 років", sizes: [["PJ-59793-3", "3 роки"], ["PJ-59793-4", "4 роки"], ["PJ-59793-5", "5 років"], ["PJ-59793-6", "6 років"]] },
];
const products = [];
PJ.forEach((g) => {
  const title = `Новорічна піжама дитяча унісекс з Сантою і оленями, червона, трикотаж, ${g.range} (арт. ${g.art})`;
  const parent = g.sizes[0][0];
  g.sizes.forEach(([article, size]) => products.push({
    article, parent_article: parent, title: { ua: title }, mod_title: { ua: `${title.replace(/, [^,]+ \(арт\. \d+\)$/, "")}, ${size} (арт. ${g.art})` }, parent: { id: 1148 },
    price: g.price, currency: "UAH", presence: "В наявності", display_in_showcase: 1,
    description: { ua: pjDesc(g.range) }, h1_title: { ua: title },
    seo_title: { ua: `Новорічна піжама дитяча червона ${g.range} — купити | LETIMO` },
    seo_description: { ua: `Червона новорічна піжама для дітей ${g.range}: сорочка на ґудзиках з комірцем і штани, принт з Сантою і оленями. Унісекс. Доставка по Україні, обмін 14 днів.` },
    color: "Червоний", rozmir: size, condition: "Новий", export_to_marketplace: MP,
    images: { links: [IMG + "pyjama-01.jpg"], override: true },
  }));
});
{
  const title = "Комплект «Мій перший Новий рік» для малюка: боді з довгим рукавом і штанці, червоний, 6–24 міс";
  products.push({
    article: "KO-2100000268818", title: { ua: title }, mod_title: { ua: title }, parent: { id: 1127 },
    price: 338, currency: "UAH", presence: "В наявності", display_in_showcase: 1, h1_title: { ua: title },
    description: { ua: `<p><strong>Перший Новий рік буває лише раз — нехай він буде на фото.</strong></p><p>Святковий червоний комплект з веселим динозавриком у шапці Санти і написом «Мій перший Новий Рік!». Готовий образ для фотосесії під ялинкою, Миколая і першого Різдва малюка.</p><h2>Чому його обирають</h2><ul><li><strong>Боді з довгим рукавом</strong> — не задирається, тримає спинку в теплі.</li><li><strong>Кнопки на плечі</strong> — легко вдягати через голову.</li><li><strong>Штанці в комплекті</strong> — образ уже зібраний, нічого не треба докуповувати.</li><li><strong>Яскравий принт</strong> з динозавриком і сніжинками — гарно виглядає на фото.</li><li><strong>Подарунок</strong> для новонародженого на перше свято.</li></ul><p><strong>Розміри:</strong> 6–24 міс. Колір — червоний.</p><p>Доставка Новою Поштою по Україні, обмін протягом 14 днів. Самовивіз — бутик LETIMO, м. Володимир, вул. Роксолани, 3.</p>` },
    seo_title: { ua: "Комплект «Мій перший Новий рік» для малюка 6–24 міс — купити | LETIMO" },
    seo_description: { ua: "Червоний новорічний комплект для малюка: боді з довгим рукавом і штанці, принт з динозавриком «Мій перший Новий Рік!». 6–24 міс. Доставка по Україні." },
    color: "Червоний", rozmir: "6–24 міс", condition: "Новий", export_to_marketplace: MP,
    images: { links: [IMG + "dino-01.jpg"], override: true },
  });
}
async function call(fn, body) {
  const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 500), http: r.status }; }
}
(async () => {
  const log = { at: new Date().toISOString(), count: products.length };
  // фото мають бути вже на GitHub Pages
  for (const u of [IMG + "pyjama-01.jpg", IMG + "dino-01.jpg"]) {
    let ok = false; for (let i = 0; i < 20 && !ok; i++) { const r = await fetch(u).catch(() => null); ok = !!(r && r.status === 200); if (!ok) await new Promise((s) => setTimeout(s, 15000)); }
    if (!ok) throw new Error("фото недоступне: " + u);
  }
  const a = await call("auth", { login: LOGIN, password: PASS });
  if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token, arts = products.map((p) => p.article);
  const ex = await call("catalog/export", { token, expr: { article: arts } });
  log.before = ex.response && ex.response.products ? ex.response.products.map((p) => p.article) : ex;
  if (Array.isArray(log.before) && log.before.length) log.stop = "артикули вже є — нічого не роблю";
  else { log.import = await call("catalog/import", { token, products }); await new Promise((r) => setTimeout(r, 20000)); }
  const after = await call("catalog/export", { token, expr: { article: arts } });
  log.after = after.response && after.response.products ? after.response.products.map((p) => ({ article: p.article, parent_article: p.parent_article, title: p.title, mod_title: p.mod_title, price: p.price, presence: p.presence, parent: p.parent, rozmir: p.rozmir, color: p.color, images: (p.images || []).length, link: p.link || p.url })) : after;
  fs.mkdirSync(path.join(__dirname, "..", "_diag"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "hs-add-newyear.json"), JSON.stringify(log, null, 1));
  console.log(JSON.stringify(log).slice(0, 3000));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
