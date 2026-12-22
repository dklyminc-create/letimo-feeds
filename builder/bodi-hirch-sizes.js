"use strict";
// 22.12.2026 (Дмитро: «68 74 86 по 1 штуці», «три окремі розміри на сайті і введи в срм»): гірчичне боді з горлом KO-2100000509843.
// Чинний артикул стає розміром 68; 74 і 86 — нові артикули. Спершу KeyCRM (залишок по 1), потім letimo.com.ua (модифікації однієї картки).
const API = "https://letimo.com.ua/api/", KC = "https://openapi.keycrm.app/v1", WH = 1;
const KEY = String(process.env.KEYCRM_API_KEY || "").trim(), LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const DRY = !["go", "h1"].includes(process.env.MODE);
const BASE = "KO-2100000509843";
const S = [["68", BASE], ["74", BASE + "-74"], ["86", BASE + "-86"]];
const T = "Боді з довгим рукавом і горлом однотонне, гірчичне";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function kc(method, url, body) {
  for (let a = 0; a < 4; a++) {
    const r = await fetch(KC + url, { method, headers: { Authorization: "Bearer " + KEY, Accept: "application/json", "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429) { await sleep(5000); continue; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t.slice(0, 300); } await sleep(1100); return { status: r.status, body: j };
  }
}
const offer = async (sku) => (((await kc("GET", "/offers?include=product&filter[sku]=" + encodeURIComponent(sku))).body || {}).data || []).find((o) => o.sku === sku);
const pick = (o) => o && { sku: o.sku, name: o.product && o.product.name, qty: o.quantity, reserve: o.in_reserve, price: o.price, buy: o.purchased_price, barcode: o.barcode };
async function hs(fn, body) { const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 400), http: r.status }; } }
(async () => {
  const arts = S.map((s) => s[1]);
  const a = await hs("auth", { login: LOGIN, password: PASS }); if (a.status !== "OK") throw new Error("сайт: auth " + a.status);
  const token = a.response.token; const exp = async () => (((await hs("catalog/export", { token, expr: { article: arts } })).response || {}).products || []);
  const site0 = await exp(); const cur = site0.find((p) => p.article === BASE); if (!cur) throw new Error("на сайті немає " + BASE);
  const main = await offer(BASE); if (!main) throw new Error("у KeyCRM немає " + BASE);
  console.log("BHS до: KeyCRM " + JSON.stringify(pick(main)) + " | сайт " + JSON.stringify(site0.map((p) => ({ article: p.article, parent: p.parent_article, title: p.title, mod: p.mod_title, price: p.price, presence: p.presence, rozmir: p.rozmir, qty: p.quantity, residues: p.residues, images: p.images, link: p.link }))));
  if (DRY) return;
  if (Number(main.in_reserve) > 0) throw new Error("є резерв — зупиняюсь");
  // KeyCRM
  if (process.env.MODE !== "h1") {
  console.log("BHS назва 68: " + (await kc("PUT", "/products/" + main.product_id, { name: T + ", 68 см" })).status);
  for (const [sz, sku] of S.slice(1)) if (!(await offer(sku))) {
    const r = await kc("POST", "/products", { name: T + ", " + sz + " см", sku, barcode: sku.replace(/[^A-Za-z0-9]/g, ""), price: main.price, purchased_price: main.purchased_price, currency_code: "UAH", ...(main.product && main.product.category_id ? { category_id: main.product.category_id } : {}) });
    console.log("BHS створено " + sku + ": " + r.status + (r.status >= 300 ? " " + JSON.stringify(r.body) : "")); if (r.status >= 300) throw new Error("KeyCRM не створив " + sku);
  }
  await sleep(4000);
  console.log("BHS залишки: " + (await kc("PUT", "/offers/stocks", { warehouse_id: WH, stocks: arts.map((sku) => ({ sku, quantity: 1 })) })).status);
  }
  // сайт
  const img = (cur.images || []).map((i) => (typeof i === "string" ? i : i.link || i.url)).filter(Boolean).map((u) => u.replace(/\+/g, "%2B")); // «+» в адресі інакше читається як пробіл
  const one = (v) => (v && typeof v === "object" ? v.ua || v.uk || Object.values(v)[0] : v);
  const prods = S.map(([sz, art]) => {
    const p = { article: art, parent_article: BASE, mod_title: { ua: T + ", " + sz + " см" }, h1_title: { ua: T }, rozmir: sz + " см", color: "Гірчичний",
      seo_title: { ua: "Боді з горлом гірчичне 68, 74, 86 см — купити | LETIMO" }, seo_description: { ua: "Гірчичне однотонне боді з горлом і довгим рукавом, розміри 68, 74 і 86 см. Кнопки на плечі й знизу. Доставка по Україні." } };
    if (process.env.MODE === "h1") return { article: art, parent_article: BASE, h1_title: { ua: T }, seo_title: { ua: "Боді з горлом гірчичне 68, 74, 86 см — купити | LETIMO" }, seo_description: { ua: "Гірчичне однотонне боді з горлом і довгим рукавом, розміри 68, 74 і 86 см. Кнопки на плечі й знизу. Доставка по Україні." } };
    if (art !== BASE) Object.assign(p, { title: { ua: T }, parent: { id: 1130 }, price: cur.price, currency: "UAH", presence: "В наявності", display_in_showcase: 1, condition: "Новий", export_to_marketplace: "Facebook Feed;Google Feed for Merchant Center", description: { ua: one(cur.description) }, images: { links: img, override: true } });
    return p;
  });
  const imp = await hs("catalog/import", { token, products: prods }); console.log("BHS імпорт сайт: " + JSON.stringify(imp).slice(0, 1500));
  await sleep(25000);
  for (const s of arts) console.log("BHS після KeyCRM " + JSON.stringify(pick(await offer(s))));
  (await exp()).forEach((p) => console.log("BHS після сайт " + JSON.stringify({ article: p.article, parent: p.parent_article, mod: p.mod_title, price: p.price, presence: p.presence, rozmir: p.rozmir, images: (p.images || []).length, link: p.link })));
})().catch((e) => { console.log("BHS помилка: " + e.message); process.exitCode = 1; });
