"use strict";
// 11.12.2026 (Дмитро прислав фото, підтвердив відповідність): комбінезони LETIMO з плащівки, молочний і шоколадний (фото 10/11 Дмитра) на letimo.com.ua.
// Артикули = артикули KeyCRM (наявність далі веде site-own-presence.js). Ціни з KeyCRM. Фото — з img/kidopt у репозиторії.
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const IMG = "https://raw.githubusercontent.com/dklyminc-create/letimo-feeds/main/img/kidopt/";
const IMGL = "https://raw.githubusercontent.com/dklyminc-create/letimo-feeds/main/img/letimo/";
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
const T = "Комбінезон демісезонний з плащівки LETIMO для малюка, стьобаний, з капюшоном-вушками";
const D = `<p><strong>Легкий стьобаний комбінезон для прогулянок у прохолодну погоду — весна та осінь.</strong></p><p>Комбінезон LETIMO з плащової тканини: верх захищає від вітру й мряки, а стьобка хвилями тримає форму. Капюшон з вушками, довга блискавка від горловини до ніжки — малюка легко вдягати. Ніжки закриті, на рукавах — трикотажні манжети, які не пускають холод.</p><ul><li><strong>Тканина верху:</strong> плащівка</li><li><strong>Сезон:</strong> демісезон — весна, осінь</li><li><strong>Застібка:</strong> блискавка</li><li><strong>Капюшон:</strong> з вушками</li><li><strong>Розміри:</strong> 62, 68, 74 см</li><li><strong>Виробник:</strong> LETIMO, Україна</li></ul>`;
const C = { "шоколадний": ["Шоколадний", "kombinezon-plashchivka-shokolad.jpg", ["LETIMO-043", "LETIMO-044", "LETIMO-045"]], "молочний": ["Молочний", "kombinezon-plashchivka-molochnyi.jpg", ["LETIMO-046", "LETIMO-047", "LETIMO-048"]] };
const SZ = ["62", "68", "74"], PR = [1063, 1098, 1113];
Object.keys(C).forEach((c) => C[c][2].forEach((art, i) => {
  const mod = `Комбінезон демісезонний з плащівки LETIMO, ${c}, ${SZ[i]} см`;
  P.push({ article: art, parent_article: "LETIMO-043", title: { ua: T }, mod_title: { ua: mod }, parent: { id: 1135 },
    price: PR[i], currency: "UAH", presence: "В наявності", display_in_showcase: 1, h1_title: { ua: mod },
    description: { ua: D + tail }, seo_title: { ua: `Комбінезон демісезонний дитячий з плащівки LETIMO ${c} ${SZ[i]} см — купити | LETIMO` },
    seo_description: { ua: `Стьобаний демісезонний комбінезон LETIMO з плащівки, ${c}, ${SZ[i]} см. Капюшон з вушками, блискавка, закриті ніжки. Українське виробництво, доставка по Україні.` },
    color: C[c][0], rozmir: SZ[i], brand: "LETIMO", condition: "Новий", export_to_marketplace: MP,
    images: { links: [IMGL + C[c][1]], override: true } });
}));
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
