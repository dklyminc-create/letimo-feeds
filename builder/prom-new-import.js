"use strict";
// 16.12.2026 (Дмитро: «робот одразу повинен був це робити»).
// Автоімпорт Prom «раз на 4 год» НЕ завантажує фото (у звітах 03:48, 14:05, 18:13, 22:21, 06:10 немає етапу «Імпорт фотографій»),
// тож нові товари з'являлись на Prom без фото і не потрапляли в каталог (19 новинок Talvi 16.12).
// Тут: коли у Prom-фіді з'являються нові офери — робот сам запускає імпорт через Prom API (POST /products/import_url)
// з оновленням фото (images_urls), а через ≥2 год перевіряє по API, що в нових товарів є фото. Немає — повторює (до 3 разів),
// далі пише тривогу в _data/prom-photo-alert.txt.
// Режими: PROM_NEW_IMPORT=live (типово) | dry (нічого не запускає, лише лог).
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const ROOT = path.join(__dirname, "..");
const TOKEN = String(process.env.PROM_API_TOKEN || "").trim();
const MODE = String(process.env.PROM_NEW_IMPORT || "live").trim();
const API = "https://my.prom.ua/api/v1";
const FEED_URL = "https://dklyminc-create.github.io/letimo-feeds/prom.xml.gz";
// 16.12.2026 (Дмитро: «чому кожен раз іде імпорт з фото?»): імпорт з фото — ЛИШЕ міні-файлом з новими оферами та їхніми групами.
// Раніше робот запускав повний фід з images_urls → Prom перевіряв фото всіх 13 тис. товарів (години) і блокував інші імпорти.
const MINI_FILE = path.join(ROOT, "prom-new.xml");
const MINI_URL = "https://dklyminc-create.github.io/letimo-feeds/prom-new.xml";
const MINI_MAX = 400;
const ST = path.join(ROOT, "_data", "prom-new-import.json");
const ALERT = path.join(ROOT, "_data", "prom-photo-alert.txt");
// Ті самі поля, що увімкнені в налаштуваннях імпорту кабінету (усі), — щоб API-імпорт не відрізнявся від ручного.
const FIELDS = ["name", "sku", "price", "images_urls", "presence", "quantity_in_stock", "description", "group", "keywords", "attributes", "discount", "labels", "gtin", "mpn", "name_ua", "keywords_ua", "description_ua"];
const CHECK_AFTER_MIN = 120, MAX_TRIES = 3, MAX_CHECK_IDS = 40;
const H = { Authorization: "Bearer " + TOKEN, Accept: "application/json", "Content-Type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
const kyiv = () => new Date().toLocaleString("uk-UA", { timeZone: "Europe/Kyiv" });
const ageMin = (t) => (Date.now() - Date.parse(t)) / 60000;

function offers(xml) {
  const m = new Map();
  for (const o of xml.matchAll(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g)) {
    const id = (o[1].match(/\bid="([^"]+)"/) || [])[1];
    if (!id) continue;
    m.set(id, { g: (o[1].match(/\bgroup_id="([^"]+)"/) || [])[1] || "", pic: /<picture>/.test(o[2]) });
  }
  return m;
}
async function api(method, url, body) {
  const r = await fetch(API + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  return { status: r.status, j, t: t.slice(0, 300) };
}
function onePerGroup(ids, cur) {
  const seen = new Set(), out = [];
  for (const id of ids) { const g = (cur.get(id) || {}).g || id; if (seen.has(g)) continue; seen.add(g); out.push(id); if (out.length >= MAX_CHECK_IDS) break; }
  return out;
}

(async () => {
  const cur = offers(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "prom.xml.gz"))).toString("utf8"));
  if (cur.size < 1000) { console.log("PNI: у prom.xml.gz лише " + cur.size + " оферів — схоже на збій збірки, нічого не роблю"); return; }
  let st = null; try { st = JSON.parse(fs.readFileSync(ST, "utf8")); } catch (e) {}
  const before = JSON.stringify(st);
  if (!st) {
    st = { known: [...cur.keys()].sort(), pending: [], imports: [], checks: [], log: [] };
    // Перший запуск: 19 новинок Talvi 16.12 без фото — поставити їм перевірку фото (ручний імпорт 09:23 мав їх підтягнути).
    const seed = String(process.env.PNI_SEED || "").split(",").map((s) => s.trim()).filter((id) => cur.has(id));
    if (seed.length) st.checks.push({ ids: onePerGroup(seed, cur), t: now(), tries: 0, why: "16.12 новинки Talvi без фото" });
    st.log.unshift(kyiv() + " ініціалізація: відомо " + cur.size + " оферів; перевірок фото: " + st.checks.length);
    console.log("PNI: " + st.log[0]);
  }
  const known = new Set(st.known);
  const fresh = [...cur.keys()].filter((id) => !known.has(id));
  if (fresh.length) {
    const p = new Set(st.pending); fresh.forEach((id) => p.add(id)); st.pending = [...p];
    st.log.unshift(kyiv() + " нові офери у Prom-фіді: " + fresh.length + " (" + fresh.slice(0, 8).join(",") + (fresh.length > 8 ? ",…" : "") + ")");
    console.log("PNI: " + st.log[0]);
  }
  // 30.12.2026: разова черга — перегрупування чи нові назви відправляємо міні-файлом (група цілком), а не повним імпортом на години. Кожен key виконується один раз.
  try { for (const q of JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "prom-mini-queue.json"), "utf8")).queue || []) {
    if (!q.key || (st.qdone || []).includes(q.key)) continue;
    st.pending = [...new Set([...st.pending, ...q.ids.map(String)])]; (st.qdone = st.qdone || []).push(q.key);
    st.log.unshift(kyiv() + " черга: " + q.key + " (" + q.ids.length + ")"); console.log("PNI: " + st.log[0]);
  } } catch (e) { console.log("PNI: черга — " + e.message); }
  st.pending = st.pending.filter((id) => cur.has(id)); // прибрані з фіду — не чекаємо
  st.known = [...new Set([...st.known, ...cur.keys()])].sort(); // усі колись бачені: товар, що випав і повернувся, не запускає імпорт

  if (!TOKEN) { console.log("PNI: немає PROM_API_TOKEN — лише облік"); return save(); }

  // 1) Статус нашого останнього імпорту
  const last = st.imports[0];
  if (last && !last.final) {
    const r = await api("GET", "/products/import/status/" + encodeURIComponent(last.id));
    if (r.status === 200 && r.j) {
      const s = r.j; last.status = s.status || "?";
      last.res = ["created", "updated", "imported", "not_changed", "with_errors_count", "total"].map((k) => k + "=" + (s[k] ?? "-")).join(" ");
      if (s.status === "SUCCESS" || s.status === "PARTIAL" || s.status === "FATAL") last.final = true;
      if (s.status === "FATAL") st.log.unshift(kyiv() + " ІМПОРТ " + last.id + " FATAL: " + JSON.stringify(s.errors || "").slice(0, 200));
      console.log("PNI: імпорт " + last.id + " статус " + last.status + " " + last.res);
    } else console.log("PNI: статус імпорту " + last.id + " — HTTP " + r.status + " " + r.t);
  }

  // 2) Перевірка фото в товарів, яким імпорт мав їх підтягнути
  for (const c of st.checks) {
    if (ageMin(c.t) < CHECK_AFTER_MIN) continue;
    const miss = [];
    for (const id of c.ids) {
      const r = await api("GET", "/products/by_external_id/" + encodeURIComponent(id));
      const p = (r.j && r.j.product) || null;
      // 16.12.2026: Prom віддає main_image-заглушку «no-image-…» для товару без фото — це НЕ фото
      const realMain = p && p.main_image && !/no-image/i.test(String(p.main_image));
      const has = p && (realMain || (Array.isArray(p.images) && p.images.length));
      if (!has) miss.push(id + (r.status !== 200 ? "(HTTP " + r.status + ")" : ""));
      await sleep(350);
    }
    c.tries++; c.t = now(); c.miss = miss;
    if (!miss.length) { c.done = true; st.log.unshift(kyiv() + " фото на Prom є у всіх " + c.ids.length + " перевірених нових товарів"); }
    else if (c.tries >= MAX_TRIES) {
      c.done = true; st.log.unshift(kyiv() + " ТРИВОГА: після " + c.tries + " спроб без фото на Prom: " + miss.join(","));
      fs.writeFileSync(ALERT, kyiv() + " Prom: нові товари досі без фото після " + c.tries + " імпортів: " + miss.join(",") + "\n");
    } else {
      const p = new Set(st.pending); miss.forEach((m) => p.add(m.replace(/\(.*$/, ""))); st.pending = [...p];
      st.log.unshift(kyiv() + " без фото на Prom (" + miss.length + "/" + c.ids.length + "): " + miss.slice(0, 8).join(",") + " — повторю імпорт");
    }
    console.log("PNI: " + st.log[0]);
  }
  st.checks = st.checks.filter((c) => !c.done);

  // 3) Нові офери → міні-файл prom-new.xml (лише вони + усі офери їхніх груп різновидів, щоб група була цілісна).
  //    Наступний запуск, коли GitHub Pages уже віддає цей файл, запускає імпорт САМЕ його з фото.
  //    ЗАПОБІЖНИК: mark_missing_product_as ЗАВЖДИ "none" — товари, яких немає в міні-файлі, Prom не чіпає (інакше зняв би з наявності весь магазин).
  if (st.pending.length) {
    const xml = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "prom.xml.gz"))).toString("utf8");
    const groups = new Set(st.pending.map((id) => (cur.get(id) || {}).g).filter(Boolean));
    const pend = new Set(st.pending);
    const head = xml.slice(0, xml.indexOf("<offers>") + "<offers>".length), tail = xml.slice(xml.lastIndexOf("</offers>"));
    const picked = [];
    for (const m of xml.matchAll(/<offer\b([^>]*)>[\s\S]*?<\/offer>/g)) {
      const id = (m[1].match(/\bid="([^"]+)"/) || [])[1], g = (m[1].match(/\bgroup_id="([^"]+)"/) || [])[1];
      if (pend.has(id) || (g && groups.has(g))) picked.push(m[0]);
    }
    if (picked.length > MINI_MAX) console.log("PNI: міні-файл " + picked.length + " оферів > " + MINI_MAX + " — все одно лише міні-файл (повний фід з фото не запускаю)");
    const mini = head + "\n" + picked.join("\n") + "\n" + tail;
    let old = ""; try { old = fs.readFileSync(MINI_FILE, "utf8"); } catch (e) {}
    if (old !== mini) { fs.writeFileSync(MINI_FILE, mini); console.log("PNI: prom-new.xml — " + picked.length + " оферів (нових " + st.pending.length + ", груп " + groups.size + ")"); }
    let served = null;
    try { const r = await fetch(MINI_URL + "?t=" + Date.now(), { cache: "no-store" }); if (r.ok) served = await r.text(); } catch (e) { console.log("PNI: не вдалося прочитати опублікований міні-файл: " + e.message); }
    const ready = served && served.includes(picked.join("\n")); // 28.12.2026: опублікований файл має збігатися з поточним, разом із порядком оферів (перший у групі = основний)
    const busy = last && !last.final && ageMin(last.t) < 180;
    if (!ready) console.log("PNI: опублікований prom-new.xml ще не той — чекаю наступного запуску");
    else if (busy) console.log("PNI: наш імпорт " + last.id + " ще йде — чекаю");
    else if (MODE !== "live") console.log("PNI: DRY — запустив би імпорт міні-файлу (" + picked.length + " оферів)");
    else {
      const body = { url: MINI_URL, force_update: false, only_available: false, only_update: false, mark_missing_product_as: "none", updated_fields: FIELDS };
      const r = await api("POST", "/products/import_url", body);
      if (r.status === 200 && r.j && r.j.status === "success" && r.j.id) {
        st.imports.unshift({ id: String(r.j.id), t: now(), n: st.pending.length, mini: picked.length });
        st.checks.push({ ids: onePerGroup(st.pending, cur), t: now(), tries: 0 });
        st.log.unshift(kyiv() + " запущено імпорт Prom " + r.j.id + " (міні-файл з фото: " + picked.length + " оферів) для " + st.pending.length + " нових");
        st.pending = [];
      } else st.log.unshift(kyiv() + " імпорт Prom не запустився (повторю за 30 хв): HTTP " + r.status + " " + r.t);
      console.log("PNI: " + st.log[0]);
    }
  }
  return save();

  function save() {
    st.imports = st.imports.slice(0, 20); st.log = st.log.slice(0, 60);
    if (JSON.stringify(st) !== before) fs.writeFileSync(ST, JSON.stringify(st));
    console.log("PNI: очікують імпорту " + st.pending.length + ", перевірок фото " + st.checks.length);
  }
})().catch((e) => console.log("PNI: помилка " + e.message));
