"use strict";
// 12.12.2026: партія KidOpt (рахунок №30581, Midirik / Findik / ЛІО) на letimo.com.ua. Дані — _data/kidopt-30581.json.
// Артикули = артикули KeyCRM. Кожна модель — одна картка, принти/розміри — модифікації. Фото: 2 кадри (Higgsfield, звірені з оригіналами).
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const MP = "Facebook Feed;Google Feed for Merchant Center";
const tail = `<p>В наявності в бутику LETIMO у Володимирі, відправка Новою Поштою та Укрпоштою по всій Україні, обмін 14 днів.</p>`;
const D = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "_data", "kidopt-30581.json"), "utf8")).cards;
const isBody = (c) => c.cat === 1130;
const P = D.map((c) => {
  const kind = isBody(c) ? "Боді" : (/Ромпер/.test(c.mod) ? "Ромпер" : "Чоловічок");
  const desc = `<p><strong>${c.mod}.</strong></p><p>${isBody(c) ? "Боді з довгим рукавом для щоденного носіння: м’яке, не тисне, легко перевдягати завдяки кнопкам." : "Зручний чоловічок для сну й прогулянок удома: м’яка бавовняна тканина, легко вдягати й перевдягати."}</p><ul><li><strong>Бренд:</strong> ${c.brand}</li><li><strong>Малюнок / колір:</strong> ${c.print}</li><li><strong>Особливості:</strong> ${c.desc}</li><li><strong>Розмір:</strong> ${c.size}</li></ul>`;
  const br = c.brand === "Без бренду" ? "" : " " + c.brand;
  return {
    article: c.article, parent_article: c.parent, title: { ua: c.title }, mod_title: { ua: c.mod }, h1_title: { ua: c.mod }, parent: { id: c.cat },
    price: c.price, currency: "UAH", presence: "В наявності", display_in_showcase: 1,
    description: { ua: desc + tail },
    seo_title: { ua: `${kind} для немовляти${br} ${c.print}, ${c.size} — купити | LETIMO` },
    seo_description: { ua: `${c.mod}. ${isBody(c) ? "Боді з довгим рукавом" : "Дитячий чоловічок"} для малюка, ${c.desc}. В наявності, доставка по Україні, обмін 14 днів.` },
    color: c.color, rozmir: c.size, brand: c.brand, condition: "Новий", export_to_marketplace: MP,
    images: { links: c.img, override: true },
  };
});
async function call(fn, body) { const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 500), http: r.status }; } }
(async () => {
  const log = { at: new Date().toISOString() };
  const urls = [...new Set(P.flatMap((p) => p.images.links))];
  for (const u of urls) { const r = await fetch(u).catch(() => null); if (!(r && r.status === 200)) throw new Error("фото недоступне: " + u); }
  const a = await call("auth", { login: LOGIN, password: PASS }); if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token, arts = P.map((p) => p.article);
  const ex = await call("catalog/export", { token, expr: { article: arts } });
  const before = ex.response && ex.response.products ? ex.response.products.map((p) => p.article) : [];
  const todo = P.filter((p) => !before.includes(p.article));
  log.before = before.length; log.todo = todo.length; log.errors = [];
  for (let i = 0; i < todo.length; i += 20) {
    const r = await call("catalog/import", { token, products: todo.slice(i, i + 20) });
    ((r.response && r.response.log) || []).forEach((l) => { const bad = (l.info || []).filter((x) => x.code !== 0 && x.code !== 22 && x.code !== 28); if (bad.length) log.errors.push([l.article, bad.map((x) => x.code + ":" + x.message).join(";")]); });
    if (r.status !== "OK") log.errors.push(["batch" + i, JSON.stringify(r).slice(0, 300)]);
  }
  await new Promise((r) => setTimeout(r, 30000));
  const after = await call("catalog/export", { token, expr: { article: arts } });
  const pr = (after.response && after.response.products) || [];
  log.after = pr.length; log.bad = pr.filter((p) => !(p.images || []).length).map((p) => p.article);
  log.links = [...new Set(pr.filter((p) => p.article === p.parent_article || !p.parent_article).map((p) => p.link))];
  console.log("HSLOG " + JSON.stringify(log));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
