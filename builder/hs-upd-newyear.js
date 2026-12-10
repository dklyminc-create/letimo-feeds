"use strict";
// 10.12.2026 (Дмитро: власне фото, «прибери лишнє і публікуємо»): у новорічних піжамах (59790/59721/59793) замість чужого фото —
// фото з бутику (фон прибрано), назва й опис — за реальним товаром: принт ялинки/льодяники/падуб, білі плюшеві манжети, шапка з помпоном і тапочки.
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const IMG = "https://d8j0ntlcm91z4.cloudfront.net/user_3L25UGJgYE0Ow5V3oAWDkwqiEds/hf_20261210_145612_849633a3-6b9c-444f-8f81-382538af8889.png"; // ретуш Higgsfield (GPT Image 2.6) з фото бутику
const desc = (range) => `<p><strong>Святковий образ від ранку під ялинкою до вечері з родиною.</strong></p><p>Новорічна дитяча піжама-костюм: сорочка на ґудзиках з відкладним комірцем і штани з яскравим святковим принтом — ялинки, льодяники, гілочки падуба, ялинкові кульки, шапки Санти і сніжинки. Рукави й штанини оздоблені білим плюшевим хутром, як у костюма Санти.</p><h2>Що в комплекті</h2><ul><li><strong>Сорочка</strong> на ґудзиках з відкладним комірцем.</li><li><strong>Штани</strong> з білими плюшевими манжетами.</li><li><strong>Шапка Санти</strong> з білим хутряним відворотом і помпоном.</li><li><strong>Тапочки</strong> з тим самим принтом.</li></ul><h2>Чому його обирають</h2><ul><li><strong>Готовий образ</strong> для новорічних фото, ранку в садочку і зустрічі з Миколаєм — нічого не треба докуповувати.</li><li><strong>М'яка тканина</strong>, приємна до тіла.</li><li><strong>Унісекс</strong> — пасує і хлопчикам, і дівчаткам; можна вдягнути братика й сестричку однаково.</li><li><strong>Подарунок</strong>, який дитина одразу захоче вдягнути.</li></ul><p><strong>Розміри:</strong> ${range}. Колір — червоний.</p><p>Доставка Новою Поштою по Україні, обмін протягом 14 днів. Самовивіз — бутик LETIMO, м. Володимир, вул. Роксолани, 3.</p>`;
const PJ = [
  { art: "59790", range: "9–24 міс", sizes: [["PJ-59790-9", "9 міс"], ["PJ-59790-12", "12 міс"], ["PJ-59790-24", "24 міс"]] },
  { art: "59721", range: "2–5 років", sizes: [["PJ-59721-4", "4 роки"], ["PJ-59721-5", "5 років"]] },
  { art: "59793", range: "3–6 років", sizes: [["PJ-59793-3", "3 роки"], ["PJ-59793-4", "4 роки"], ["PJ-59793-5", "5 років"], ["PJ-59793-6", "6 років"]] },
];
const base = "Новорічна піжама дитяча з шапкою Санти і тапочками, червона";
const products = [];
PJ.forEach((g) => {
  const title = `${base}, ${g.range} (арт. ${g.art})`;
  g.sizes.forEach(([article, size]) => products.push({
    article, title: { ua: title }, h1_title: { ua: title }, mod_title: { ua: `${base}, ${size} (арт. ${g.art})` },
    description: { ua: desc(g.range) },
    seo_title: { ua: `Новорічна піжама дитяча з шапкою і тапочками ${g.range} — купити | LETIMO` },
    seo_description: { ua: `Новорічний костюм-піжама для дітей ${g.range}: сорочка, штани з плюшевими манжетами, шапка Санти з помпоном і тапочки. Унісекс. Доставка по Україні, обмін 14 днів.` },
    images: { links: [IMG], override: true },
  }));
});
async function call(fn, body) {
  const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 500), http: r.status }; }
}
(async () => {
  const log = { at: new Date().toISOString() };
  let ok = false; for (let i = 0; i < 20 && !ok; i++) { const r = await fetch(IMG).catch(() => null); ok = !!(r && r.status === 200); if (!ok) await new Promise((s) => setTimeout(s, 15000)); }
  if (!ok) throw new Error("фото недоступне");
  const a = await call("auth", { login: LOGIN, password: PASS });
  if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token, arts = products.map((p) => p.article);
  const ex = await call("catalog/export", { token, expr: { article: arts } });
  const have = ex.response && ex.response.products ? ex.response.products.map((p) => p.article) : [];
  if (have.length !== arts.length) { log.stop = "знайдено " + have.length + " з " + arts.length; }
  else { log.import = await call("catalog/import", { token, products }); await new Promise((r) => setTimeout(r, 15000)); }
  const after = await call("catalog/export", { token, expr: { article: arts } });
  log.after = after.response && after.response.products ? after.response.products.map((p) => ({ article: p.article, title: p.title, mod_title: p.mod_title, images: (p.images || []).length, price: p.price, presence: p.presence, link: p.link || p.url })) : after;
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "hs-upd-newyear.json"), JSON.stringify(log, null, 1));
  console.log(JSON.stringify(log).slice(0, 2500));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
