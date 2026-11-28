"use strict";
// 28.11.2026 (Дмитро: «так», ціни 1700/1800): додати на letimo.com.ua 2 кардигани LETIMO Handmade через Horoshop API catalog/import.
// Фото — з GitHub Pages цього репозиторію (img/handmade). Результат і перевірка → _diag/hs-add-handmade.json
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const IMG = "https://dklyminc-create.github.io/letimo-feeds/img/handmade/";
const imgs = (p, n) => Array.from({ length: n }, (_, i) => IMG + p + "-" + String(i + 1).padStart(2, "0") + ".jpg");
const common = `<h2>Склад і догляд</h2><ul><li><strong>Склад:</strong> 100% мікрополіестер (плюшева пряжа Alize Puffy Fine, Туреччина).</li><li><strong>Безпека:</strong> пряжа сертифікована за стандартом OEKO-TEX Standard 100 — перевірена на відсутність шкідливих речовин.</li><li><strong>Виробництво:</strong> Україна, ручна робота — зв'язано руками, без спиць і гачка.</li><li><strong>Догляд:</strong> ручне або делікатне машинне прання при 30 °C, не відбілювати, не сушити в пральній машині, сушити горизонтально на рівній поверхні, без хімчистки.</li></ul><p><strong>Лімітована серія LETIMO Handmade</strong> — кожен кардиган існує в одному екземплярі. Доставка Новою Поштою по Україні, обмін протягом 14 днів.</p>`;
const P = [
  {
    article: "LETIMO-096", rozmir: "74–80", price: 1700, img: imgs("milk", 8),
    title: "Кардиган LETIMO Handmade плюшевий з молочними квітами, ручна робота, какао, 74–80 (6–12 міс)",
    seo_title: "Плюшевий кардиган для малюка ручної роботи з квітами 74–80 — купити | LETIMO",
    seo_description: "В'язаний вручну плюшевий кардиган LETIMO Handmade з об'ємними молочними квітами, 74–80 (6–12 міс). Пряжа OEKO-TEX, дерев'яні ґудзики. Доставка по Україні.",
    desc: `<p><strong>Таку річ не купиш у мас-маркеті — її зв'язали руками.</strong></p><p>М'який, як плюшевий ведмедик, і теплий, як мамині обійми. Кардиган з лімітованої серії LETIMO Handmade зв'язала вручну українська майстриня — петля за петлею. Шість об'ємних квітів молочного кольору теж зв'язані й пришиті вручну, а дерев'яні ґудзики мають напис «Handmade with Love».</p><h2>Чому мами його обирають</h2><ul><li><strong>Ніжна плюшева пряжа</strong> — оксамитова на дотик, не колеться і не подразнює шкіру малюка.</li><li><strong>Об'ємні квіти ручної роботи</strong> — кардиган сам по собі прикраса, без зайвих аксесуарів.</li><li><strong>Кольори какао і молочний</strong> — пасують і дівчинці, і хлопчику.</li><li><strong>Готовий образ для фото</strong> — перше Різдво, хрестини, зимова фотосесія.</li><li><strong>Зручний крій</strong> — укорочена довжина й об'ємні рукави не заважають повзати, застібка на 2 ґудзики.</li><li><strong>Подарунок, який запам'ятається</strong> — такої речі більше ні в кого не буде.</li></ul><p><strong>Розмір:</strong> 74–80 (6–12 місяців).</p>` + common,
  },
  {
    article: "LETIMO-097", rozmir: "92–104", price: 1800, img: imgs("pink", 10),
    title: "Кардиган LETIMO Handmade плюшевий з рожевими квітами, ручна робота, какао, 92–104 (1,5–4 роки)",
    seo_title: "В'язаний кардиган для дівчинки з рожевими квітами 92–104 ручна робота — LETIMO",
    seo_description: "Плюшевий кардиган LETIMO Handmade з вісьмома об'ємними рожевими квітами, ручна робота, 92–104 (1,5–4 роки). Пряжа OEKO-TEX. Доставка по Україні, обмін 14 днів.",
    desc: `<p><strong>Вісім рожевих квітів — і кожну зв'язали руками.</strong></p><p>Кардиган, у якому донечка схожа на героїню казки. Лімітована серія LETIMO Handmade: м'яка плюшева пряжа, вісім об'ємних квітів ручної роботи і дерев'яні ґудзики «Handmade with Love».</p><h2>Чому його обирають</h2><ul><li><strong>М'який і теплий</strong> — плюшева пряжа не колеться, у ньому затишно навіть узимку.</li><li><strong>Вісім об'ємних квітів</strong> — кожна зв'язана й пришита вручну.</li><li><strong>Какао з рожевим</strong> — ніжне поєднання, що пасує до джинсів, сукні й лосин.</li><li><strong>Для особливих днів</strong> — Новий рік, день народження, садочок, фотосесія.</li><li><strong>Вільний крій</strong> з об'ємними рукавами, застібка на 3 ґудзики — легко вдягається поверх гольфа.</li><li><strong>Подарунок ручної роботи</strong>, який хочеться зберегти на згадку.</li></ul><p><strong>Розмір:</strong> 92–104 (1,5–4 роки).</p>` + common,
  },
];
async function call(fn, body) {
  const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 500), http: r.status }; }
}
(async () => {
  const log = { at: new Date().toISOString() };
  const a = await call("auth", { login: LOGIN, password: PASS });
  if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token;
  // захист: не перезаписувати, якщо артикули вже існують
  const ex = await call("catalog/export", { token, expr: { article: P.map((p) => p.article) } });
  log.before = ex.response && ex.response.products ? ex.response.products.map((p) => p.article) : ex;
  if (Array.isArray(log.before) && log.before.length) { log.stop = "артикули вже є — нічого не роблю"; }
  else {
    const products = P.map((p) => ({
      article: p.article, title: { ua: p.title }, mod_title: { ua: p.title }, parent: { id: 1150 }, brand: "LETIMO",
      price: p.price, currency: "UAH", presence: "В наявності", display_in_showcase: 1,
      description: { ua: p.desc }, seo_title: { ua: p.seo_title }, seo_description: { ua: p.seo_description }, h1_title: { ua: p.title },
      color: "Какао", rozmir: p.rozmir, condition: "Новий",
      export_to_marketplace: "Facebook Feed;Google Feed for Merchant Center",
      characteristics: { consist: "100% мікрополіестер", country: "Україна" },
      images: { links: p.img, override: true },
    }));
    log.import = await call("catalog/import", { token, products });
    await new Promise((r) => setTimeout(r, 15000));
  }
  const after = await call("catalog/export", { token, expr: { article: P.map((p) => p.article) } });
  log.after = after.response && after.response.products ? after.response.products.map((p) => ({ article: p.article, title: p.title, price: p.price, presence: p.presence, brand: p.brand, parent: p.parent, rozmir: p.rozmir, color: p.color, images: (p.images || []).length, link: p.link || p.url })) : after;
  fs.mkdirSync(path.join(__dirname, "..", "_diag"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "hs-add-handmade.json"), JSON.stringify(log, null, 1));
  console.log(JSON.stringify(log).slice(0, 2000));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
