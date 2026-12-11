"use strict";
// 11.12.2026 (Дмитро: «все вистав, всі кольори, всі розміри»): рукавиці Talvi «Плюшик» власного складу (накл. Talvi №51823)
// на letimo.com.ua через Horoshop API catalog/import (механіка як hs-add-newyear.js). Артикули = артикули KeyCRM,
// тож наявність далі веде site-own-presence.js. Ціна 340 (KeyCRM). Фото — окреме фото кожного кольору з talvi-ukraine.com
// (товар 7847, перевірено візуально 11.12.2026) + деталь і фото на дитині. Лог → _diag/hs-add-pliushyk.json
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const IMG = "https://talvi-ukraine.com/image/cache/catalog/product_7847_";
const MP = "Facebook Feed;Google Feed for Merchant Center";
const COL = { KOR: ["коричневий", "Коричневий", 101004], MOL: ["молочний", "Молочний", 101005], SVPUDRA: ["світла пудра", "Світла пудра", 101006], SVBEZH: ["світлий беж", "Світлий беж", 101007], TBEZH: ["темний беж", "Темний беж", 101009] };
const SIZE = { "012M": ["0–12 міс", "0-12 міс"], "13R": ["1–3 роки", "1-3 роки"], "36R": ["3–6 років", "3-6 років"] };
const ITEMS = [["KOR", "012M"], ["MOL", "012M"], ["SVPUDRA", "012M"], ["SVBEZH", "012M"], ["TBEZH", "012M"], ["KOR", "13R"], ["TBEZH", "13R"], ["KOR", "36R"], ["TBEZH", "36R"]];
const TITLE = "Дитячі рукавиці на флісі Talvi «Плюшик», теплі плюшеві рукавички для малюка";
const desc = `<p><strong>М'які плюшеві рукавиці, в яких маленьким ручкам тепло навіть у мороз.</strong></p>
<p>Рукавиці Talvi «Плюшик» пошиті з пухнастої тканини тедді, а всередині — теплий фліс. Однопала модель без пальчиків: малюку легко вдягати, а тепло не виходить. М'яка резинка на зап'ястку тримає рукавичку на руці й не дає снігу потрапити всередину.</p>
<ul><li><strong>Верх:</strong> тедді — 80% поліестер, 20% віскоза</li><li><strong>Підкладка:</strong> фліс, 100% поліестер</li><li><strong>Сезон:</strong> осінь, зима, демісезон</li><li><strong>Розміри:</strong> 0–12 міс, 1–3 роки, 3–6 років</li><li><strong>Для кого:</strong> унісекс — для дівчаток і хлопчиків</li><li><strong>Виробник:</strong> Talvi, Україна</li></ul>
<p>Пасують до шапок і шоломів Talvi — легко зібрати теплий комплект на зиму. В наявності в бутику LETIMO у Володимирі, відправка Новою Поштою та Укрпоштою по всій Україні, обмін 14 днів.</p>`;
const products = ITEMS.map(([c, s]) => {
  const [cl, Cl, v] = COL[c], [su, s2] = SIZE[s], article = `TV-PLIUSHYK-${c}-${s}`;
  return {
    article, parent_article: "TV-PLIUSHYK-KOR-012M", title: { ua: TITLE },
    mod_title: { ua: `Рукавиці Talvi «Плюшик», ${cl}, ${su}` }, parent: { id: 1088 },
    price: 340, currency: "UAH", presence: "В наявності", display_in_showcase: 1,
    description: { ua: desc }, h1_title: { ua: `Дитячі рукавиці на флісі Talvi «Плюшик», ${cl}, ${su}` },
    seo_title: { ua: `Рукавиці дитячі на флісі Talvi «Плюшик» ${cl} ${su} — купити | LETIMO` },
    seo_description: { ua: `Теплі плюшеві рукавиці Talvi «Плюшик» на флісі, ${cl}, ${su}. Тедді зверху, фліс всередині, резинка на зап'ястку. Українське виробництво. Доставка по Україні.` },
    color: Cl, rozmir: s2, brand: "Talvi", condition: "Новий", export_to_marketplace: MP,
    images: { links: [IMG + v + "_image-1000x1000.jpg", IMG + "3_image-1000x1000.jpg", IMG + "4_image-1000x1000.jpg"], override: true },
  };
});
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
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "hs-add-pliushyk.json"), JSON.stringify(log, null, 1));
  console.log(JSON.stringify(log).slice(0, 3000));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
