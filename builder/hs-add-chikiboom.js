"use strict";
// 11.12.2026 (Дмитро: «прожени через хигфилд, 2 кадри на річ, ціну з урахуванням комісії маркетплейсу»): пелюшки ChikiBoom власного складу на letimo.com.ua.
// Артикули = артикули KeyCRM (наявність далі веде site-own-presence.js). Ціни сайту = ціни KeyCRM; націнку під комісію додають фіди (mpPrice_ CB-).
// Фото — 2 кадри Higgsfield на позицію, звірені з оригіналами. Кожна пелюшка — окрема картка (різні принти), категорія 1105 «Пелюшки».
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const MP = "Facebook Feed;Google Feed for Merchant Center";
const tail = `<p>В наявності в бутику LETIMO у Володимирі, відправка Новою Поштою та Укрпоштою по всій Україні, обмін 14 днів.</p>`;
const TYPES = {
  "муслін жатий": { full: "Пелюшка муслінова жата ChikiBoom", seo: "Муслінова пелюшка", mat: "жатий муслін (бавовна)",
    lead: "Легка дихаюча пелюшка з жатого мусліну — для сповивання, як ковдрочка в коляску чи легке покривало влітку.",
    body: "Жатий муслін з кожним пранням стає м’якшим, швидко сохне й не потребує прасування. Тканина дихає, тож малюк не перегрівається." },
  "муслін": { full: "Пелюшка муслінова ChikiBoom", seo: "Муслінова пелюшка", mat: "муслін (бавовна)",
    lead: "Легка дихаюча муслінова пелюшка — для сповивання, як ковдрочка в коляску чи легке покривало.",
    body: "Муслін м’якне з кожним пранням, швидко сохне й добре пропускає повітря, тож малюк не перегрівається." },
  "муслін двошаровий": { full: "Пелюшка муслінова двошарова ChikiBoom", seo: "Двошарова муслінова пелюшка", mat: "муслін двошаровий (бавовна)",
    lead: "Двошарова муслінова пелюшка — для сповивання, в коляску, як легка ковдрочка чи рушник після купання.",
    body: "Два шари мусліну дають трохи більше тепла, але тканина так само дихає, м’якне з пранням і швидко сохне." },
  "фланель": { full: "Пелюшка фланелева ChikiBoom", seo: "Фланелева пелюшка", mat: "фланель (бавовна)",
    lead: "Тепла м’яка фланелева пелюшка для сповивання, на пеленальний столик і в ліжечко.",
    body: "М’яка фланель приємна до шкіри, добре вбирає вологу й зберігає тепло — особливо для осені та зими." },
  "бавовняна": { full: "Пелюшка бавовняна ChikiBoom", seo: "Бавовняна пелюшка", mat: "бавовна",
    lead: "Тонка бавовняна пелюшка на кожен день — для сповивання, на столик і в ліжечко.",
    body: "Гладка бавовняна тканина легко переться й швидко сохне. Базова пелюшка, якої в пологовий і вдома треба кілька." },
  "непромокальна": { full: "Пелюшка непромокальна ChikiBoom", seo: "Непромокальна пелюшка", mat: "бавовна + водонепроникний шар, окантовка",
    lead: "Непромокальна пелюшка-клейонка з бавовняним верхом — захищає ліжечко, столик і коляску.",
    body: "Зверху м’яка бавовна, знизу — шар, що не пропускає вологу. Краї обшиті окантовкою, пелюшка не сиплеться і витримує часте прання." },
};
const P = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "_data", "chikiboom-cards.json"), "utf8")).map((o) => {
  const T = TYPES[o.type];
  const name = `${T.full}, ${o.print}, ${o.size} см`;
  const desc = `<p><strong>${T.lead}</strong></p><p>${T.body}</p><ul><li><strong>Матеріал:</strong> ${T.mat}</li><li><strong>Малюнок:</strong> ${o.print}</li><li><strong>Розмір:</strong> ${o.size} см</li><li><strong>Бренд:</strong> ChikiBoom</li></ul>`;
  return {
    article: o.article, parent_article: o.article, title: { ua: name }, mod_title: { ua: name }, h1_title: { ua: name }, parent: { id: 1105 },
    price: o.price, currency: "UAH", presence: "В наявності", display_in_showcase: 1,
    description: { ua: desc + tail },
    seo_title: { ua: `${T.seo} для новонародженого ChikiBoom ${o.print} ${o.size} см — купити | LETIMO` },
    seo_description: { ua: `${T.seo} ChikiBoom «${o.print}», ${o.size} см, ${T.mat}. Для сповивання, ліжечка й коляски. В наявності, доставка по Україні, обмін 14 днів.` },
    color: o.color, brand: "ChikiBoom", condition: "Новий", export_to_marketplace: MP,
    images: { links: o.img, override: true },
  };
});
async function call(fn, body) {
  const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 500), http: r.status }; }
}
(async () => {
  const log = { at: new Date().toISOString() };
  for (const p of P) for (const u of p.images.links) { const r = await fetch(u).catch(() => null); if (!(r && r.status === 200)) throw new Error("фото недоступне: " + u); }
  const a = await call("auth", { login: LOGIN, password: PASS }); if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token, arts = P.map((p) => p.article);
  const ex = await call("catalog/export", { token, expr: { article: arts } });
  log.before = ex.response && ex.response.products ? ex.response.products.map((p) => p.article) : ex;
  const todo = process.env.FORCE === "1" ? P : P.filter((p) => !(Array.isArray(log.before) && log.before.includes(p.article))); // 22.12.2026: FORCE=1 — оновити й наявні (фото)
  if (todo.length) { log.import = await call("catalog/import", { token, products: todo }); await new Promise((r) => setTimeout(r, 30000)); }
  const after = await call("catalog/export", { token, expr: { article: arts } });
  log.after = after.response && after.response.products ? after.response.products.map((p) => ({ article: p.article, price: p.price, presence: p.presence && p.presence.value && p.presence.value.ua, parent: p.parent && p.parent.value, brand: p.brand && p.brand.value, images: (p.images || []).length, link: p.link })) : after;
  console.log("HSLOG " + JSON.stringify(log));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
