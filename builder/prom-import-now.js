"use strict";
// Разовий повний імпорт Prom БЕЗ фото (16.12.2026): той самий фід і ті самі поля, що в налаштуваннях кабінету, крім images_urls.
// Запуск: push файлу _diag/prom-import-now.run. Результат: _diag/prom-import-now.json (id імпорту і статуси).
const fs = require("fs");
const TOKEN = String(process.env.PROM_API_TOKEN || "").trim();
const API = "https://my.prom.ua/api/v1";
const FEED_URL = "https://dklyminc-create.github.io/letimo-feeds/prom.xml.gz";
const FIELDS = ["name", "sku", "price", "presence", "quantity_in_stock", "description", "group", "keywords", "attributes", "discount", "labels", "gtin", "mpn", "name_ua", "keywords_ua", "description_ua"];
const H = { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json", Accept: "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(method, url, body) {
  const r = await fetch(API + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  return { status: r.status, j, t: t.slice(0, 400) };
}
(async () => {
  const out = { at: new Date().toISOString(), import: null, status: [] };
  // 17.12.2026: якщо у файлі _diag/prom-import-now.run є слово "photos" — імпортуємо й фото (images_urls), як автоімпорт кабінету.
  let withPhotos = false; try { withPhotos = /photos/.test(fs.readFileSync("_diag/prom-import-now.run", "utf8")); } catch (e) {}
  if (withPhotos) FIELDS.push("images_urls");
  const body = { url: FEED_URL, force_update: false, only_available: false, only_update: false, mark_missing_product_as: "not_available", updated_fields: FIELDS };
  const r = await api("POST", "/products/import_url", body);
  out.import = { http: r.status, body: r.j || r.t };
  const iid = r.j && r.j.id;
  for (let a = 0; iid && a < 50; a++) {
    await sleep(30000);
    const s = await api("GET", "/products/import/status/" + iid);
    out.status.unshift(s.j || s.t);
    if (s.j && /SUCCESS|PARTIAL|FATAL/.test(String(s.j.status))) break;
  }
  out.status = out.status.slice(0, 3);
  fs.mkdirSync("_diag", { recursive: true });
  fs.writeFileSync("_diag/prom-import-now.json", JSON.stringify(out, null, 1));
  console.log(JSON.stringify({ import: out.import, last: out.status[0] }).slice(0, 1500));
})();
