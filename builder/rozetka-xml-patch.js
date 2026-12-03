"use strict";
// 03.12.2026: швидке зняття проданого власного складу на Rozetka через XML (без переходу прайсу на API).
// Rozetka тепер забирає прайс 56448 кожні 10 хв, а повний фід збирається раз на 30 хв.
// Цей скрипт (кожні ~5 хв) бере живі залишки KeyCRM і в уже опублікованому rozetka.xml
// ЛИШЕ ЗМЕНШУЄ кількість / вимикає наявність товарів власного складу, яких у KeyCRM поменшало.
// Нічого не вмикає і не чіпає дроп — поповнення й решта змін приходять звичайною збіркою фіду.
// Затримка після продажу: ~5 хв (крон) + ~1 хв (GitHub Pages) + до 10 хв (Rozetka) замість до ~40 хв.
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const ROOT = path.join(__dirname, "..");
const RZ = path.join(ROOT, "rozetka.xml");
const LOG_FILE = path.join(ROOT, "_data", "rz-xml-patch-log.json");
const DRY = process.env.DRY_RUN === "1";
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return d; } };
const kyiv = () => new Date().toLocaleString("uk-UA", { timeZone: "Europe/Kyiv" });

function keycrmStock() {
  const f = path.join(ROOT, "_data", "keycrm-stock.yml");
  if (!fs.existsSync(f)) return null;
  const m = new Map();
  for (const o of fs.readFileSync(f, "utf8").matchAll(/<vendorCode>([^<]*)<\/vendorCode><quantity_in_stock>(\d+)</g)) {
    m.set(o[1].replace(/&amp;/g, "&").trim(), Number(o[2]) || 0);
  }
  return m.size >= 100 ? m : null;
}

// id офера (спільний для сайту/Prom/Rozetka) → артикул сайту (= SKU у KeyCRM)
function skuById() {
  let x = "";
  const gz = path.join(ROOT, "prom.xml.gz"), pl = path.join(ROOT, "prom.xml");
  if (fs.existsSync(gz)) x = zlib.gunzipSync(fs.readFileSync(gz)).toString("utf8");
  else if (fs.existsSync(pl)) x = fs.readFileSync(pl, "utf8");
  const m = new Map();
  for (const o of x.matchAll(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g)) {
    const id = (o[1].match(/\bid="([^"]+)"/) || [])[1];
    const vc = (o[2].match(/<vendorCode>(?:<!\[CDATA\[)?\s*([^<\]\s]+)/) || [])[1];
    if (id && vc) m.set(id, vc);
  }
  return m;
}

(() => {
  const kc = keycrmStock();
  if (!kc) { console.log("Rozetka XML: немає свіжих залишків KeyCRM — нічого не змінюю"); return; }
  const sku = skuById();
  if (sku.size < 1000) { console.log("Rozetka XML: мапа артикулів підозріло мала (" + sku.size + ") — нічого не змінюю"); return; }
  let xml = fs.readFileSync(RZ, "utf8");
  const changes = [];
  xml = xml.replace(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, (all, attrs, body) => {
    const id = (attrs.match(/\bid="([^"]+)"/) || [])[1];
    const s = id && sku.get(id);
    if (!s || !kc.has(s)) return all;
    // Talvi: збірка ставить max(залишок постачальника, власний) — нуль у KeyCRM не означає «немає» (лишається дроп).
    if (/^TALVI-/i.test(s)) return all;
    // «Під замовлення» (ДоРечі): збірка тримає в наявності навіть при нулі в CRM.
    if (/під замовлення/i.test(body)) return all;
    const avail = !/available="false"/.test(attrs);
    const qm = body.match(/<stock_quantity>(\d+)<\/stock_quantity>/);
    const feedQ = avail ? Number(qm ? qm[1] : 1) : 0;
    const q = Math.min(kc.get(s), feedQ);
    if (q >= feedQ) return all;
    changes.push({ id, sku: s, from: feedQ, to: q });
    let a = attrs, b = body;
    if (q === 0) a = /available="/.test(a) ? a.replace(/available="[^"]*"/, 'available="false"') : a + ' available="false"';
    b = qm ? b.replace(/<stock_quantity>\d+<\/stock_quantity>/, "<stock_quantity>" + q + "</stock_quantity>") : b;
    return "<offer" + a + ">" + b + "</offer>";
  });
  console.log("Rozetka XML: товарів власного складу знято/зменшено — " + changes.length + (DRY ? " (DRY RUN)" : ""));
  changes.slice(0, 50).forEach((c) => console.log("  " + c.sku + " (" + c.id + "): " + c.from + " → " + c.to));
  if (!changes.length || DRY) return;
  fs.writeFileSync(RZ, xml);
  const log = readJson(LOG_FILE, []);
  changes.forEach((c) => log.unshift({ t: kyiv(), ...c }));
  fs.writeFileSync(LOG_FILE, JSON.stringify(log.slice(0, 500), null, 1));
})();
