"use strict";
// 25.11.2026: живі залишки власного складу з KeyCRM (замість YML-експорту SalesDrive — LETIMO перейшла на KeyCRM 24.11.2026).
// Читає GET https://openapi.keycrm.app/v1/offers/stocks (секрет KEYCRM_API_KEY) і пише _data/keycrm-stock.yml
// у тому самому форматі, що й YML SalesDrive: <offer><vendorCode>SKU</vendorCode><quantity_in_stock>N</quantity_in_stock></offer>.
// N = доступно (залишок мінус резерв), тож товар у резерві під замовлення одразу зникає з маркетплейсів.
// Якщо ключа немає або відповідь підозріла — файл НЕ пишеться, і будівник лишається на старому джерелі.
const fs = require("fs");
const path = require("path");

const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const OUT = path.join(__dirname, "..", "_data", "keycrm-stock.yml");
const BASE = "https://openapi.keycrm.app/v1/offers/stocks";
const MIN_OFFERS = 100;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function getPage(page) {
  const url = BASE + "?limit=50&page=" + page;
  for (let a = 0; a < 3; a++) {
    const r = await fetch(url, { headers: { Authorization: "Bearer " + KEY, Accept: "application/json" } });
    if (r.status === 429) { await sleep(5000 * (a + 1)); continue; }
    if (!r.ok) throw new Error("KeyCRM HTTP " + r.status + " на сторінці " + page);
    return r.json();
  }
  throw new Error("KeyCRM: ліміт запитів (429)");
}

(async () => {
  if (!KEY) { console.log("KeyCRM: KEYCRM_API_KEY не задано — пропускаю (лишається старе джерело залишків)"); return; }
  try { fs.unlinkSync(OUT); } catch (e) {}
  const stock = new Map();
  let page = 1, last = 1, rows = 0;
  do {
    const j = await getPage(page);
    const data = Array.isArray(j.data) ? j.data : [];
    data.forEach((o) => {
      const sku = String(o.sku || "").trim();
      if (!sku) return;
      const q = Number(o.quantity) || 0, res = Number(o.reserve) || 0;
      stock.set(sku, (stock.get(sku) || 0) + Math.max(0, Math.floor(q - res)));
      rows++;
    });
    last = Number(j.last_page) || (j.next_page_url ? page + 1 : page);
    page++;
    if (page <= last) await sleep(1100); // ліміт KeyCRM: 60 запитів/хв
  } while (page <= last && page <= 60);

  // 10.12.2026: псевдоніми — артикул у KeyCRM не збігається з артикулом картки на сайті (а в KeyCRM вже є продажі, артикул не змінити).
  // Залишок дублюємо під артикул сайту, щоб наявність на сайті й маркетплейсах ішла з KeyCRM, а не з дроп-синхронізації Talvi.
  const ALIAS = { "TV-VUSHANKA-MOL-5458": "TALVI-02403-84674", "TV-VUSHANKA-SVSIRYI-5458": "TALVI-02403-84964", "TV-MALIUK-NEBES-80100": "TALVI-03215-96834", "TV-MALIUK-MOL-80100": "TALVI-03215-83088", "TV-MALIUK-SVROZH-80100": "TALVI-03215-102923", "TV-TOTO-VESELKY-10080": "TALVI-04924-102309", "TV-04806-SBEZH-5052": "TALVI-04796-100737" }; // 11.12.2026: «Агнеса» світлий беж 50–52 = у Talvi колір 985 «Бежевий» (іншого бежевого в моделі немає)
  Object.keys(ALIAS).forEach((k) => { if (stock.has(k) && !stock.has(ALIAS[k])) stock.set(ALIAS[k], stock.get(k)); });
  // 11.12.2026: MagBaby власного складу — у KeyCRM «MB-<артикул>», на сайті просто «<артикул>» (Oliver, Nord). Без псевдоніма наявність ішла з дропу MagBaby.
  [...stock.keys()].forEach((k) => { const m = /^MB-(\d{6,})$/.exec(k); if (m && !stock.has(m[1])) stock.set(m[1], stock.get(k)); });

  if (stock.size < MIN_OFFERS) { console.log("KeyCRM: замало позицій (" + stock.size + ") — файл не записую"); return; }
  let x = '<?xml version="1.0" encoding="UTF-8"?>\n<yml_catalog><shop><offers>\n';
  stock.forEach((q, sku) => { x += "<offer><vendorCode>" + esc(sku) + "</vendorCode><quantity_in_stock>" + q + "</quantity_in_stock></offer>\n"; });
  x += "</offers></shop></yml_catalog>\n";
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, x);
  // 10.12.2026: список артикулів власного складу (є в KeyCRM) — для Apps Script drPresenceSync(): ці артикули ДоРечі
  // синхронізація постачальника не чіпає (їх наявність веде KeyCRM → builder/site-own-presence.js). Пишемо лише при зміні.
  const SKUS = path.join(__dirname, "..", "_data", "keycrm-skus.json");
  // 29.12.2026: поки ДоРечі у відпустці, їхні артикули теж у списку «не чіпати» — інакше скрипт Google щогодини повертав би їх у наявність на сайті
  const keep = new Set(stock.keys());
  try { if (require("./supplier-pause").active("dorechi")) require("zlib").gunzipSync(fs.readFileSync(path.join(__dirname, "..", "prom.xml.gz"))).toString("utf8").replace(/<vendorCode>(?:<!\[CDATA\[)?\s*(DR-[^<\]\s]+)/g, (a, k) => { keep.add(k); return a; }); } catch (e) { console.log("Відпустка ДоРечі, список: " + e.message); }
  const skus = JSON.stringify({ own: [...keep].sort() });
  let prevSkus = ""; try { prevSkus = fs.readFileSync(SKUS, "utf8"); } catch (e) {}
  if (prevSkus !== skus) fs.writeFileSync(SKUS, skus);
  const sum = [...stock.values()].reduce((a, b) => a + b, 0);
  console.log("KeyCRM: залишки " + stock.size + " артикулів (рядків " + rows + "), доступно всього " + sum + " шт → " + path.relative(process.cwd(), OUT));
})().catch((e) => { console.log("KeyCRM недоступний: " + e.message + " — лишається старе джерело залишків"); try { fs.unlinkSync(OUT); } catch (_) {} });
