"use strict";
// 13.12.2026 (Дмитро прислав фото, «точнісінько такий самий як рожевий»): сірий флісовий костюм LETIMO з коміром-стійкою на letimo.com.ua.
// Окрема картка кольору (як у решти лінійки), розділ «Одяг/Костюми» (1109), як у рожевого LETIMO-053. Артикули/ціни — з KeyCRM.
// 13.12.2026 14:02 Дмитро: «колір там темніший на тон» — фото замінено на темніші на тон (override тільки фото).
// Фото: 1) фото Дмитра, очищене в Higgsfield; 2) крупний план кофти (Higgsfield) — обидва звірені з оригіналом.
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const CF = "https://d8j0ntlcm91z4.cloudfront.net/user_3L25UGJgYE0Ow5V3oAWDkwqiEds/hf_20261213_";
const IMGS = [CF + "120303_11276a6b-1831-4c94-8558-05396a82e1c4.png", CF + "120303_a3c9b066-f418-4241-af4f-c8dc5f0b884d.png"];
const MP = "Facebook Feed;Google Feed for Merchant Center";
const T = "Костюм флісовий з коміром-стійкою LETIMO, сірий";
const D = `<p>Флісовий костюм LETIMO — кофта на блискавці з високим коміром-стійкою і штани зі стрілками. Теплий, легкий комплект для прогулянок, садочка й активних ігор. Спокійний сірий колір пасує і хлопчикам, і дівчаткам.</p>
<ul>
<li><strong>Тканина:</strong> м'який велюровий поліфліс — теплий, легкий, приємний до тіла, швидко сохне після прання.</li>
<li><strong>Кофта на блискавці з коміром-стійкою</strong> — закриває шию від вітру, легко вдягнути і зняти.</li>
<li><strong>Дві великі накладні кишені</strong> спереду.</li>
<li><strong>Резинка внизу і на рукавах</strong> тримає тепло.</li>
<li><strong>Штани на резинці зі стрілками</strong> і манжетами внизу.</li>
</ul>
<p><strong>Колір:</strong> сірий.</p>
<p><strong>Догляд:</strong> делікатне прання при 30 °C, без відбілювачів, сушити в розправленому вигляді.</p>
<h3>Таблиця розмірів</h3>
<table><thead><tr><th>Розмір</th><th>Зріст дитини, см</th><th>Вік</th></tr></thead><tbody><tr><td>80</td><td>75–80</td><td>9–12 міс</td></tr><tr><td>86</td><td>81–86</td><td>1–1,5 року</td></tr><tr><td>92</td><td>87–92</td><td>1,5–2 роки</td></tr><tr><td>98</td><td>93–98</td><td>2–3 роки</td></tr><tr><td>104</td><td>99–104</td><td>3–4 роки</td></tr><tr><td>110</td><td>105–110</td><td>4–5 років</td></tr></tbody></table>
<p>Розмір дитячого одягу дорівнює зросту дитини в сантиметрах. Якщо малюк між розмірами або швидко росте — беріть більший.</p>
<h3>Часті запитання</h3>
<p><strong>Як підібрати розмір?</strong><br>Орієнтуйтеся на зріст дитини: розмір на бирці — це зріст у сантиметрах.</p>
<p><strong>Що робити, якщо розмір не підійшов?</strong><br>Обміняємо або повернемо гроші протягом 14 днів, якщо річ без слідів носіння і з бирками.</p>
<p>LETIMO — власний бренд дитячого одягу. Відправляємо Новою Поштою по всій Україні, самовивіз — бутик LETIMO, м. Володимир, вул. Роксолани, 3.</p>`;
const S = [["LETIMO-058", "80", 865], ["LETIMO-059", "86", 993], ["LETIMO-060", "92", 1090], ["LETIMO-095", "98", 1188], ["LETIMO-061", "104", 1285], ["LETIMO-062", "110", 1384]];
const P = S.map(([art, sz, pr]) => ({
  article: art, parent_article: "LETIMO-058", title: { ua: T }, mod_title: { ua: `${T}, ${sz} см` }, parent: { id: 1109 },
  price: pr, currency: "UAH", presence: "В наявності", display_in_showcase: 1, h1_title: { ua: "Костюм флісовий з коміром-стійкою, сірий" },
  description: { ua: D }, seo_title: { ua: "Костюм флісовий дитячий з коміром-стійкою, сірий, 80–110 см — купити | LETIMO" },
  seo_description: { ua: "Теплий дитячий флісовий костюм сірого кольору: кофта на блискавці з коміром-стійкою і штани зі стрілками. Власний бренд LETIMO. Доставка Новою Поштою, обмін 14 днів." },
  rozmir: sz, brand: "LETIMO", condition: "Новий", export_to_marketplace: MP, images: { links: IMGS, override: true },
}));
async function call(fn, body) { const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 500), http: r.status }; } }
(async () => {
  for (const u of IMGS) { const r = await fetch(u); if (r.status !== 200) throw new Error("фото недоступне " + u); }
  const a = await call("auth", { login: LOGIN, password: PASS }); if (a.status !== "OK") throw new Error("auth"); const token = a.response.token, arts = S.map((s) => s[0]);
  const ex = await call("catalog/export", { token, expr: { article: arts } });
  const before = ex.response && ex.response.products ? ex.response.products.map((p) => p.article) : [];
  const todo = P.filter((p) => !before.includes(p.article));
  const upd = P.filter((p) => before.includes(p.article)).map((p) => ({ article: p.article, images: { links: IMGS, override: true } }));
  if (upd.length) { const im = await call("catalog/import", { token, products: upd }); console.log("HSLOG imgupd " + JSON.stringify(im).slice(0, 900)); await new Promise((r) => setTimeout(r, 20000)); }
  console.log("HSLOG before " + JSON.stringify(before) + " todo " + todo.length);
  if (todo.length) { const im = await call("catalog/import", { token, products: todo }); console.log("HSLOG import " + JSON.stringify(im).slice(0, 1500)); await new Promise((r) => setTimeout(r, 20000)); }
  const af = await call("catalog/export", { token, expr: { article: arts } });
  console.log("HSLOG after " + JSON.stringify(((af.response && af.response.products) || []).map((p) => ({ a: p.article, pa: p.parent_article, pr: p.price, pres: p.presence && p.presence.value && p.presence.value.ua, cat: p.parent && p.parent.value, sz: p.rozmir && p.rozmir.value && p.rozmir.value.ua, img: (p.images || []).length, imgs: (p.images || []).map((x) => String(x).slice(-40)), link: p.link }))));
})().catch((e) => { console.log("помилка " + e.message); process.exitCode = 1; });
