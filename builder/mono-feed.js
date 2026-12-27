"use strict";
// 27.12.2026: пробні файли для monoмаркету — products.xml (<Market>, картки) і offers.json (ціни й залишки).
// Формат звірено з двома магазинами, що вже там працюють; офіційну документацію дають після договору — тоді перевірити ще раз.
// Лише товари «в наявності» зі справжнім штрихкодом виробника. Коди, що починаються з 2, — внутрішні (не GTIN), їх пропускаємо.
// Запуск: node builder/mono-feed.js <тека>. У розклад і на GitHub Pages НЕ підключено.
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const ROOT = path.join(__dirname, ".."), OUT = process.argv[2] || path.join(ROOT, "mono");
const TIMI = JSON.parse(fs.readFileSync(path.join(ROOT, "_data/timi-prices.json"), "utf8"));
const RATE = 0.15, NET = 100, PAY = 7, WAREHOUSE = "letimo-main"; // 15% — одяг при 10 платежах, із запасом; склад створюється в кабінеті
const xml = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "prom.xml.gz"))).toString("utf8");
const FL = JSON.parse(fs.readFileSync(path.join(ROOT, "_data/prom-floor.json"), "utf8")).all || {};
const ent = { nbsp: " ", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", laquo: "«", raquo: "»", quot: '"', apos: "'", hellip: "…", times: "×", deg: "°", bull: "•", lt: "<", gt: ">", amp: "&" };
const dec = (s) => String(s).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&(\w+);/g, (m, n) => (n in ent ? ent[n] : m));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const raw = (o, t) => { const m = o.match(new RegExp("<" + t + "(?: [^>]*)?>([\\s\\S]*?)</" + t + ">")); return m ? m[1].replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, "").trim() : ""; };
const cats = {}; for (const m of xml.matchAll(/<category\b([^>]*)>([\s\S]*?)<\/category>/g)) { const id = m[1].match(/\bid="(\d+)"/); const p = m[1].match(/parentId="(\d+)"/); if (id) cats[id[1]] = { n: dec(m[2].replace(/<!\[CDATA\[|\]\]>/g, "")).trim(), p: p && p[1] }; }
const catPath = (id) => { const r = []; for (let c = id, i = 0; cats[c] && i < 6; c = cats[c].p, i++) r.unshift(cats[c].n); return r.join(" > "); };
const ean = (b) => /^\d{13}$/.test(b) && (10 - [...b.slice(0, 12)].reduce((s, c, i) => s + c * (i % 2 ? 3 : 1), 0) % 10) % 10 === +b[12];
function title(name) { // до 100 знаків, без розділових знаків; колір і розмір лишаємо завжди
  let s = dec(name).replace(/\(устілка (\d+),(\d) см\)/, (_, a, b) => "устілка " + a + b + " мм").replace(/\(устілка (\d+) см\)/, "устілка $10 мм").replace(/\(Timi Tex\)/, "Timi Tex").replace(/\([^)]*\)/g, "");
  let p = s.split(/,\s+/).map((x) => x.replace(/[«»"“”:;!?|]/g, "").replace(/\.(?=\s|$)/g, "").replace(/\s[–—-]\s/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  const join = () => p.join(" ").replace(/,/g, " ").replace(/\s+/g, " ");
  const keep = (x, i) => i === 0 || /розмір|\d+\s*см|\d+[–-]\d+/.test(x);
  for (let i = p.length - 1; i > 0 && join().length > 100; i--) if (/%|на липучц|блискавц|утепл|хутр|для /.test(p[i]) && !keep(p[i], i)) p.splice(i, 1);
  return join();
}
function desc(h) {
  let s = h.replace(/<video[\s\S]*?<\/video>/gi, "").replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<table[\s\S]*?<\/table>/gi, (t) => { const r = [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => [...m[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => c[1].replace(/<[^>]+>/g, "").trim())).filter((x) => x.length); return "<ul>" + r.map((x) => "<li>" + x.join(" / ") + "</li>").join("") + "</ul>"; })
    .replace(/<h[1-6][^>]*>/gi, "<h5>").replace(/<\/h[1-6]>/gi, "</h5>")
    .replace(/<(\/?)(\w+)[^>]*>/g, (m, c, t) => (/^(h5|p|ul|li|br)$/i.test(t) ? "<" + (t.toLowerCase() === "br" ? "" : c) + t.toLowerCase() + ">" : ""));
  s = dec(s).replace(/([\p{L}\d)»%]) {3}(?=[\p{L}\d«])/gu, "$1 — ").replace(/(\d) {1,3}C(?=[,.\s<])/g, "$1 °C") // на сайті в частині описів загубились тире й «°»
    .replace(/(?<![\d-])(\d{1,3}) (\d{1,3})(?=\s*(?:°C|см|міс|рок|років|рік|\(|<|\/|,|\.|—|$))/g, "$1–$2").replace(/\s+/g, " ").replace(/<li>\s*<p>/g, "<li>").replace(/<\/p>\s*<\/li>/g, "</li>");
  s = s.replace(/<(p|li)>((?:(?!<\/?\1>)[\s\S])*?)<\/\1>/g, (m, t, b) => (/letimo|летімо|https?:|напишіть нам|бутик|Більше моделей бренду|Пакунок малюка|Оплата на рахунок/i.test(b) ? m.replace(/[^.!?<>]*(?:letimo|летімо|https?:|напишіть нам|бутик|Більше моделей бренду|Пакунок малюка|Турбота про дитину|Оплата на рахунок|карткою програми)[^.!?<>]*[.!?]?/gi, "") : m));
  s = s.replace(/п яти/g, "п’яти").replace(/пальця дорослого\s+це/g, "пальця дорослого — це");
  for (let i = 0; i < 3; i++) s = s.replace(/<(p|li|h5|ul)>(?:\s|<br>)*<\/\1>/g, "");
  return s.replace(/>\s+</g, "><").trim();
}
const X = [], J = [], warn = [], skip = { internal: 0, bad: 0 }, seen = {}, tab = [];
for (const m of xml.matchAll(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g)) {
  const o = m[2], b = raw(o, "barcode"); if (!b || !/available="true"/.test(m[1])) continue;
  if (/^2/.test(b)) { skip.internal++; continue; } if (!ean(b)) { skip.bad++; continue; }
  const code = dec(raw(o, "vendorCode")), id = m[1].match(/\bid="([^"]+)"/)[1];
  if (seen[b]) { warn.push(code + ": штрихкод уже в " + seen[b]); continue; } seen[b] = code;
  const q = Number(raw(o, "quantity_in_stock")) || 0; if (q < 1) { warn.push(code + ": кількість 0"); continue; }
  const base = Number(raw(o, "price")), old0 = Number(raw(o, "oldprice")) || 0, timi = (TIMI[code] || {}).buy || 0, cost = (FL[code] || [])[2] || timi;
  const floor = cost ? Math.ceil((cost + (timi ? 50 : NET)) / (1 - RATE)) : 0, price = Math.max(base, floor), old = old0 > price ? old0 : null;
  if (!cost) warn.push(code + ": закупка невідома, прибуток не перевірено");
  const t = title(raw(o, "name_ua")); if (t.length > 100) warn.push(code + ": назва " + t.length + " знаків");
  const pics = [...o.matchAll(/<picture>([\s\S]*?)<\/picture>/g)].map((x) => dec(x[1]).trim()).slice(0, 10); if (!pics.length) { warn.push(code + ": без фото"); continue; }
  const par = []; for (const x of o.matchAll(/<param name="([^"]+)"[^>]*>([\s\S]*?)<\/param>/g)) { const n = dec(x[1]), v = dec(x[2].replace(/<!\[CDATA\[|\]\]>/g, "")).trim(); if (v && !par.some((y) => y[0] === n && y[1] === v)) par.push([n, v]); }
  const brand = dec(raw(o, "vendor")).replace(/^Timi$/, "Timi Tex"), cat = catPath(raw(o, "categoryId")), ctry = raw(o, "country");
  X.push(["<offer>", `<id>${esc(id)}</id>`, `<code>${esc(code)}</code>`, `<vendor_code>${esc(code)}</vendor_code>`, `<title><![CDATA[${t}]]></title>`, `<barcode>${b}</barcode>`, `<category>${esc(cat)}</category>`, `<brand>${esc(brand)}</brand>`, "<availability>Є в наявності</availability>",
    `<description><![CDATA[${desc(raw(o, "description_ua")).replace(/]]>/g, "]] >")}]]></description>`, "<image_link>", ...pics.map((u) => `<picture>${esc(u)}</picture>`), "</image_link>", "<tags>", ...par.map(([n, v]) => `<param name="${esc(n)}">${esc(v)}</param>`), "</tags>", "</offer>"].join("\n"));
  const cc = { "Україна": "UA", "Китай": "CN", "Польща": "PL", "Туреччина": "TR" }[ctry];
  J.push({ code, price, old_price: old, availability: true, stock: q, warehouses: [{ id: WAREHOUSE, stock: q }], warranty_type: "no", warranty_period: 0, max_pay_in_parts: PAY, days_to_dispatch: 1, manufacture: cc ? { country_code: cc } : null });
  tab.push({ code, b, brand, cat, t, q, base, price, old, cost, pics: pics.length, par: par.length });
}
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "products.xml"), '<?xml version="1.0" encoding="UTF-8"?>\n<Market>\n<offers>\n' + X.join("\n") + "\n</offers>\n</Market>\n");
fs.writeFileSync(path.join(OUT, "offers.json"), JSON.stringify({ updatedAt: new Date().toISOString(), total: J.length, data: J }, null, 1));
fs.writeFileSync(path.join(OUT, "_table.json"), JSON.stringify(tab)); 
console.log("товарів " + J.length, JSON.stringify(skip), "попереджень " + warn.length); warn.slice(0, 40).forEach((w) => console.log(" ! " + w));
