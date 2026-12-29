"use strict";
// 15.12.2026 (Дмитро: «так обов'язково… щоб це відбувалося саме собою без нагадувань»):
// новинки Talvi (нові моделі, кольори, розміри) автоматично з'являються на letimo.com.ua, а звідти — у всіх фідах маркетплейсів.
//
// Джерело: знімок таблиці «LETIMO — Talvi залишки (дроп)» (_data/sheets/<id>.json, Apps Script оновлює кожні 2 год, повні рядки A–L).
// Що на сайті: вивантаження Horoshop (усі артикули TALVI-…) + перевірка catalog/export перед імпортом (наявні артикули не чіпаємо).
// Картка = назва товару (усі розміри й кольори однієї назви — одна картка, як у наявних картках Talvi).
//   • нова назва → нова картка (лише якщо в Talvi є хоч одна позиція в наявності); категорія — за розділом Talvi;
//   • назва вже є на сайті → нові кольори/розміри додаються в наявну картку (parent_article, категорія й тексти — з неї).
// Ціна = дроп × 2 (правило 03.11). Фото — з talvi-ukraine.com (фото кольору + загальні); без фото не додаємо (правило 18.10).
// Наявність доданих тут артикулів далі веде цей же скрипт (стан _data/talvi-new-skus.json), маркетплейси — збирач фідів за таблицею.
// Режими: DRY=1 — лише план (_diag/talvi-new.json), нічого не змінює; TEST=N — лише перші N карток; MAX — запобіжник кількості артикулів.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const API = "https://letimo.com.ua/api/";
const SRC = "https://letimo.com.ua/content/export/9aec9cbbb7b577072f1ee03a1e75285a.xml";
const TV_FILE = path.join(ROOT, "_data", "sheets", "1ZAh8By5KHTX_YDADrLq9kYtFds8yiW_1GLaPp1TAT3I.json");
const STATE = path.join(ROOT, "_data", "talvi-new-skus.json");
const SKIP = path.join(ROOT, "_data", "talvi-new-skip.json");
const HIST = path.join(ROOT, "_data", "talvi-new-log.json");
const DIAG = path.join(ROOT, "_diag", "talvi-new.json");
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const PAUSE = require("./supplier-pause").active("talvi"); // 29.12.2026: відпустка Talvi
const DRY = process.env.DRY === "1";
const TEST = Number(process.env.TEST || 0);
const MAX = Number(process.env.MAX || 1500);
const MP = "Facebook Feed;Google Feed for Merchant Center";
const IMG = "https://talvi-ukraine.com/image/cache/catalog/product_";

const CAT = { shapki: 1128, shlemy: 1128, nabory: 1128, panamki: 1128, kepky: 1128, manishki: 1122, sharfy: 1122, rukavychky: 1088, pledy: 1108, povyazki: 1136 };
const HEAD = { shapki: 1, shlemy: 1, nabory: 1, panamki: 1, kepky: 1, povyazki: 1 };
function odyahCat(t) {
  t = t.toLowerCase();
  if (/костюм/.test(t)) return 1109; if (/сукн|сарафан/.test(t)) return 1141; if (/комбінезон/.test(t)) return 1135;
  if (/штан|лосин/.test(t)) return 1147; if (/лонгслів|футболк|сороч/.test(t)) return 1124; if (/піжам/.test(t)) return 1148;
  if (/комплект/.test(t)) return 1127; return 1150;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return d; } };
const kyiv = () => new Date().toLocaleString("uk-UA", { timeZone: "Europe/Kyiv" });
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function title(n) { return String(n || "").replace(/"([^"]+)"/g, "«$1»").replace(/[“”„]([^“”„]+)[“”„]/g, "«$1»").replace(/\s+/g, " ").trim(); }
function gkey(t) { return t.toLowerCase().replace(/[«»"'’ʼ]/g, "").replace(/\s+/g, " ").trim(); }
function xmlUn(s) { return String(s || "").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"); }
// 15.12.2026: у Horoshop характеристики спільні для всієї картки (групи різновидів), тому «Колір» — перелік усіх кольорів картки,
// а не колір одного різновиду (інакше вся картка показувала колір останнього імпортованого артикула)
// назви кольорів на старих картках бувають з кодами: «(1044) коричневий», «SM Темно-сірий», «/03 сірий меланж», «vez антрацит»
function cleanCol(c) { let t = String(c || "").trim(); for (let k = 0; k < 3; k++) t = t.replace(/^(?:\([^)]*\)|\/\d+|[A-Za-z]{2,4}\.?|\d+)\s+/, "").trim(); return t.replace(/ый$/i, "ий"); }
function groupColors(list) { const u = []; (list || []).forEach((c) => { const t = cleanCol(c); if (t && !u.some((x) => x.toLowerCase() === t.toLowerCase())) u.push(t); }); return u.map((c, i) => (i ? c.toLowerCase() : c[0].toUpperCase() + c.slice(1))).join(", "); }
function colorName(c) { const s = String(c || "").trim().replace(/^(?:\S*\d\S*\s+)+/, "").trim(); return s ? s[0].toUpperCase() + s.slice(1) : ""; }
function sizeName(s, cat) {
  s = String(s || "").trim();
  if (!s || /^one\s*size$/i.test(s)) return "Універсальний";
  const m = s.match(/^(\d+)\s*-\s*(\d+)\s*(?:рр|р)?\.?$/i);
  if (m) return m[1] + "–" + m[2] + (cat === "odyah" ? "" : " см");
  return s.replace(/(\d)\s*-\s*(\d)/g, "$1–$2");
}
const sizeNum = (s) => Number((String(s).match(/\d+/) || [9999])[0]);
function plural(n) { const a = n % 10, b = n % 100; return n + " " + (a === 1 && b !== 11 ? "колір" : a >= 2 && a <= 4 && (b < 12 || b > 14) ? "кольори" : "кольорів"); }

async function call(fn, body) {
  for (let a = 0; a < 3; a++) {
    try {
      const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { status: "HTTP" + r.status, raw: t.slice(0, 300) }; }
    } catch (e) { await sleep(3000 * (a + 1)); }
  }
  return { status: "NETWORK" };
}

// артикули TALVI-… з вивантаження сайту (потоково, файл ~60 МБ)
async function siteArticles() {
  // 15.12.2026: Хорошоп інколи віддає 403, коли кілька workflow одночасно тягнуть 60-МБ вивантаження — повтори з паузою
  let r = null;
  for (let a = 0; a < 6; a++) {
    try { r = await fetch(SRC, { headers: { "Accept-Encoding": "identity" } }); } catch (e) { r = null; if (a === 5) throw new Error("вивантаження сайту: " + e.message); }
    if (r && r.ok) break;
    console.log("вивантаження сайту: спроба " + (a + 1) + " — " + (r ? "HTTP " + r.status : "мережа") + ", повтор через " + 30 * (a + 1) + " с");
    if (r && r.body) { try { await r.body.cancel(); } catch (e) {} }
    if (a < 5) await sleep(30000 * (a + 1));
  }
  if (!r || !r.ok) throw new Error("вивантаження сайту HTTP " + (r ? r.status : "—"));
  const dec = new TextDecoder(); let buf = "", n = 0; const set = new Set();
  const grp = {}, gcol = {}, skl = {}; // 15.12.2026: групи Talvi на сайті — для спільної характеристики «Колір»
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("</offer>")) >= 0) {
      const o = buf.slice(0, i); buf = buf.slice(i + 8); n++;
      const m = o.match(/<vendorCode>(?:<!\[CDATA\[)?\s*([^<\]\s]+)/);
      if (m) {
        set.add(m[1]);
        if (/^TALVI-/.test(m[1])) {
          const s0 = o.slice(o.lastIndexOf("<offer"));
          const gid = (s0.match(/<offer\b[^>]*\bgroup_id="([^"]+)"/) || [])[1] || "s" + m[1];
          const col = xmlUn((s0.match(/<param name="Цвет">([^<]*)<\/param>/) || [])[1] || "").trim();
          const sk = xmlUn((s0.match(/<param name="Склад">([^<]*)<\/param>/) || [])[1] || "").trim();
          grp[m[1]] = gid; if (sk) skl[m[1]] = sk;
          if (col) { const a = (gcol[gid] = gcol[gid] || []); if (!a.includes(col)) a.push(col); }
        }
      }
    }
  }
  return { set, n, grp, gcol, skl };
}

const pageCache = {};
async function talviPage(url) {
  if (!url) return null;
  if (pageCache[url] !== undefined) return pageCache[url];
  let res = null;
  try {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (LETIMO catalog sync)", "Accept-Language": "uk" } });
    if (r.ok) {
      const h = await r.text();
      let desc = "";
      for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
        try {
          const j = JSON.parse(m[1]);
          const items = j["@graph"] || [j];
          items.forEach((it) => { if (it && it["@type"] === "Product" && it.description && !desc) desc = String(it.description); });
        } catch (e) {}
      }
      res = { desc };
    }
  } catch (e) {}
  await sleep(400);
  pageCache[url] = res;
  return res;
}
function parseDesc(d) {
  const lines = String(d || "")
    .replace(/<[^>]+>/g, "\n")
    .replace(/([а-яіїєґa-z0-9.)!%])([А-ЯІЇЄҐ])/g, "$1\n$2")
    .replace(/\s*(Склад\s*:|UNISEX|Unisex)/g, "\n$1")
    .split(/\n|\r/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  let sklad = "", age = ""; const bullets = [];
  lines.forEach((l) => {
    if (/^склад\s*[:\-]/i.test(l)) { if (!sklad) sklad = l.replace(/^склад\s*[:\-]\s*/i, ""); }
    else if (/^(для діток|для дітей|вік)\b/i.test(l)) { if (!age) age = l.replace(/^(для діток|для дітей|вік)\s*[:\-]?\s*/i, ""); }
    else if (/^unisex$/i.test(l)) bullets.push("Підходить і хлопчикам, і дівчаткам (unisex)");
    else if (l.length > 3 && l.length < 220 && bullets.length < 6) bullets.push(l);
  });
  return { sklad, age, bullets };
}

const imgCache = {};
async function imgOk(u) {
  if (imgCache[u] !== undefined) return imgCache[u];
  let ok = false;
  try { const r = await fetch(u, { method: "HEAD" }); ok = r.ok && /image/.test(r.headers.get("content-type") || ""); } catch (e) {}
  imgCache[u] = ok;
  return ok;
}

(async () => {
  const log = { at: kyiv(), dry: DRY, test: TEST || undefined };
  const tv = readJson(TV_FILE, null);
  const rowsAll = tv && tv["Talvi_залишки"];
  if (!rowsAll || rowsAll.length < 3000) { log.stop = "немає таблиці Talvi"; return finish(log); }
  if (!(rowsAll[1] || []).some((v, i) => i > 0 && i < 7 && String(v).trim())) { log.stop = "у знімку таблиці лише артикул і кількість — чекаю повні рядки від Apps Script"; return finish(log); }
  const rows = rowsAll.slice(1).filter((r) => /^TALVI-\d{5}-\d+$/.test(String(r[0])))
    .map((r) => ({ sku: String(r[0]), model: String(r[1]), pid: String(r[2]), name: title(r[3]), size: String(r[4] || ""), color: String(r[5] || ""), vid: String(r[6]), q: Math.max(0, Number(r[7]) || 0), drop: Number(String(r[9] || "").replace(/[^\d.]/g, "")) || 0, cat: String(r[10] || ""), link: String(r[11] || "") }));
  log.talvi = rows.length;

  const site = await siteArticles();
  log.site_offers = site.n;
  if (site.n < 5000 || site.set.size < 3000) { log.stop = "вивантаження сайту неповне (" + site.n + ")"; return finish(log); }
  const onSite = (s) => site.set.has(s);
  const skip = new Set(readJson(SKIP, []));
  const state = readJson(STATE, { skus: {} });

  // 1) наявність артикулів, які додав цей скрипт раніше
  const presUpd = [];
  rows.forEach((r) => {
    const st = state.skus[r.sku]; if (!st) return;
    const want = r.q > 0 && !PAUSE ? "В наявності" : "Немає в наявності";
    if (st.p !== want) presUpd.push({ article: r.sku, presence: want });
  });
  log.presence_changes = presUpd.length;

  // 2) новинки
  // 15.12.2026: артикули, які цей скрипт уже додав, — не новинки, навіть якщо вивантаження сайту ще не оновилось
  const fresh = rows.filter((r) => !onSite(r.sku) && !state.skus[r.sku] && !skip.has(r.sku) && r.drop > 0 && r.name);
  const groups = {};
  fresh.forEach((r) => { const k = gkey(r.name); (groups[k] = groups[k] || { name: r.name, cat: r.cat, rows: [] }).rows.push(r); });
  // представник наявної картки з такою ж назвою
  const repOf = {};
  rows.forEach((r) => { if (onSite(r.sku)) { const k = gkey(r.name); if (groups[k] && !repOf[k]) repOf[k] = r.sku; } });

  if (!LOGIN) { log.stop = "немає HS_LOGIN"; return finish(log); }
  const auth = await call("auth", { login: LOGIN, password: PASS });
  if (auth.status !== "OK") { log.stop = "авторизація Horoshop: " + auth.status; return finish(log); }
  const token = auth.response.token;
  const reps = {};
  const repArts = Object.values(repOf);
  for (let i = 0; i < repArts.length; i += 100) {
    const ex = await call("catalog/export", { token, expr: { article: repArts.slice(i, i + 100) } });
    if (ex.status !== "OK" && ex.status !== "EMPTY") { log.stop = "Horoshop не віддав наявні картки (" + ex.status + " " + JSON.stringify(ex.response || "").slice(0, 120) + ") — нічого не змінюю, спробую наступного разу"; return finish(log); }
    ((ex.response && ex.response.products) || []).forEach((p) => { reps[p.article] = p; });
  }

  const plan = []; const pending = []; const noPhoto = []; const newCols = {}; const newKc = [];
  for (const k of Object.keys(groups)) {
    const g = groups[k];
    const rep = repOf[k] && reps[repOf[k]];
    const inStock = g.rows.filter((r) => r.q > 0).length;
    if (!rep && !inStock) { pending.push(g.name + " (" + g.rows.length + ")"); continue; }
    g.rows.sort((a, b) => sizeNum(a.size) - sizeNum(b.size) || (b.q > 0) - (a.q > 0));
    const catId = rep ? (rep.parent && rep.parent.id) : (g.cat === "odyah" ? odyahCat(g.name) : CAT[g.cat] || 1128);
    let parentArt = rep ? (rep.parent_article || rep.article) : null;
    let texts = null;
    if (rep) {
      const ch = rep.characteristics || {};
      texts = { title: rep.title && rep.title.ua || g.name, description: rep.description && rep.description.ua || "", h1: rep.h1_title && rep.h1_title.ua || "", seot: rep.seo_title && rep.seo_title.ua || "", seod: rep.seo_description && rep.seo_description.ua || "", sklad: ch.sklad && ch.sklad.ua || "" };
    } else {
      const pg = await talviPage((g.rows.find((r) => r.link) || {}).link);
      const d = parseDesc(pg && pg.desc);
      const sizes = [...new Set(g.rows.map((r) => sizeName(r.size, g.cat)))];
      const colors = [...new Set(g.rows.map((r) => colorName(r.color)).filter(Boolean))];
      const head = !!HEAD[g.cat];
      let html = "<p><strong>" + esc(g.name) + "</strong> від українського бренду Talvi.</p>";
      if (d.bullets.length) html += "<h3>Що важливо</h3><ul>" + d.bullets.map((b) => "<li>" + esc(b) + "</li>").join("") + "</ul>";
      html += "<h3>Характеристики</h3><ul><li>Бренд: Talvi (Україна)</li>" + (d.sklad ? "<li>Склад: " + esc(d.sklad) + "</li>" : "") + (d.age ? "<li>Вік: " + esc(d.age) + "</li>" : "") +
        "<li>Розміри" + (head ? " (обхват голови)" : "") + ": " + esc(sizes.join(", ")) + "</li><li>Кольори: " + esc(colors.join(", ")) + "</li></ul>";
      if (head) html += "<h3>Як обрати розмір</h3><p>Виміряйте обхват голови дитини сантиметровою стрічкою по лінії над бровами й над вухами. Оберіть розмір, у діапазон якого потрапляє мірка; якщо мірка на межі — беріть більший розмір. Сумніваєтеся — напишіть нам, підкажемо.</p>";
      html += "<h3>Часті запитання</h3><p><strong>Що робити, якщо розмір не підійшов?</strong><br>Обміняємо або повернемо гроші протягом 14 днів, якщо річ без слідів використання, з бирками.</p>";
      const sz = sizes.length > 1 ? sizes[0] + " — " + sizes[sizes.length - 1] : sizes[0];
      texts = {
        title: g.name, description: html, h1: g.name + " Talvi", seot: g.name + " Talvi — купити | LETIMO",
        seod: g.name + " від українського виробника Talvi." + (d.sklad ? " Склад: " + d.sklad.split(";")[0].trim().replace(/\.$/, "") + "." : "") + " Розміри " + sz + ", " + plural(colors.length) + ". Доставка Новою Поштою, обмін і повернення 14 днів.",
        page: !!(pg && pg.desc), sklad: d.sklad,
      };
    }
    const prods = [];
    for (const r of g.rows) {
      const imgs = [];
      for (const u of [IMG + r.pid + "_" + r.vid + "_image-1000x1000.jpg", IMG + r.pid + "_0_image-1000x1000.jpg", IMG + r.pid + "_1_image-1000x1000.jpg"]) { if (await imgOk(u)) imgs.push(u); }
      if (!imgs.length) { noPhoto.push(r.sku); continue; }
      const col = colorName(r.color), sz = sizeName(r.size, g.cat);
      if (!parentArt) parentArt = r.sku;
      prods.push({
        article: r.sku, parent_article: parentArt, title: { ua: texts.title },
        mod_title: { ua: texts.title + ", " + col.toLowerCase() + ", " + sz }, parent: { id: catId },
        price: Math.round(r.drop * 2), currency: "UAH", presence: r.q > 0 && !PAUSE ? "В наявності" : "Немає в наявності", display_in_showcase: 1,
        description: { ua: texts.description }, h1_title: { ua: texts.h1 }, seo_title: { ua: texts.seot }, seo_description: { ua: texts.seod },
        color: col, rozmir: sz, brand: "Talvi", condition: "Новий", export_to_marketplace: MP,
        characteristics: Object.assign({ kolr: { ua: col }, kranaVirobnik: { ua: "Україна" } }, texts.sklad ? { sklad: { ua: texts.sklad } } : {}),
        images: { links: imgs, override: true },
      });
    }
    // «Колір» — однаковий перелік для всіх артикулів картки
    const repGid = repOf[k] && site.grp[repOf[k]];
    const gc = groupColors([...((repGid && site.gcol[repGid]) || []), ...prods.map((x) => x.color)]);
    prods.forEach((x) => { x.characteristics.kolr = { ua: gc }; });
    if (repGid) newCols[repGid] = (newCols[repGid] || []).concat(prods.map((x) => x.color));
    newKc.push(...prods.map((x) => [x.article, gc]));
    // батьківська картка має йти першою (Horoshop групує різновиди за parent_article)
    prods.sort((a, b) => (b.article === parentArt) - (a.article === parentArt));
    if (prods.length) plan.push({ name: g.name, existing: !!rep, cat: catId, parent: parentArt, n: prods.length, in_stock: prods.filter((p) => p.presence === "В наявності").length, page: texts.page, products: prods });
  }
  log.plan = { cards_new: plan.filter((p) => !p.existing).length, cards_existing: plan.filter((p) => p.existing).length, skus: plan.reduce((s, p) => s + p.n, 0), waiting_no_stock: pending.length, no_photo: noPhoto.length };
  log.pending = pending.slice(0, 60); log.no_photo = noPhoto.slice(0, 60);
  let todo = TEST ? plan.slice(0, TEST) : plan;
  let total = todo.reduce((s, p) => s + p.n, 0);
  if (total > MAX) { log.stop = "запобіжник: " + total + " артикулів > MAX " + MAX + " — нічого не імпортую"; log.sample = plan.slice(0, 3); return finish(log); }

  if (DRY) {
    const seen = {}; Object.keys(state.skus).forEach((sku) => { const gid = site.grp[sku]; if (gid && !seen[gid]) seen[gid] = sku + " → " + groupColors(site.gcol[gid] || []); });
    log.colors_groups = Object.keys(seen).length; log.colors_sample = Object.values(seen).slice(0, 12);
  }
  if (DRY) { log.sample = plan.slice(0, 4); log.cards = plan.map((p) => p.name + (p.existing ? " [+в наявну]" : " [нова]") + " — " + p.n + " шт, в наявн. " + p.in_stock + (p.page === false ? " (без опису Talvi)" : "")); return finish(log); }

  // 3) перед імпортом — ще раз: таких артикулів у Horoshop немає (навіть прихованих)
  const arts = todo.flatMap((p) => p.products.map((x) => x.article));
  const exist = new Set();
  for (let i = 0; i < arts.length; i += 100) {
    const ex = await call("catalog/export", { token, expr: { article: arts.slice(i, i + 100) } });
    if (ex.status !== "OK" && ex.status !== "EMPTY") { log.stop = "Horoshop не підтвердив, що артикулів ще немає (" + ex.status + ") — нічого не імпортую"; return finish(log); }
    ((ex.response && ex.response.products) || []).forEach((p) => exist.add(p.article));
  }
  if (exist.size) { log.already = [...exist].slice(0, 50); todo = todo.map((p) => Object.assign({}, p, { products: p.products.filter((x) => !exist.has(x.article)) })).filter((p) => p.products.length); }

  // 4) імпорт: цілими картками, партіями ≤100 артикулів
  const res = { sent: 0, errors: [], warnings: 0 };
  let batch = [];
  const flush = async () => {
    if (!batch.length) return;
    if (res.limited) { res.skipped = (res.skipped || 0) + batch.length; batch = []; return; }
    const j = await call("catalog/import", { token, products: batch });
    if (j.status !== "OK" && j.status !== "WARNING") { res.errors.push(j.status + " " + JSON.stringify(j.response || j.raw || {}).slice(0, 300)); if (/429|limit/i.test(JSON.stringify(j.response || ""))) res.limited = true; }
    else { res.sent += batch.length; const lg = (j.response && j.response.log) || []; res.warnings += lg.filter((x) => x && x.info && x.info.some && x.info.some((i) => i.code && i.code !== 0)).length; if (!res.sample_log) res.sample_log = JSON.stringify(lg.slice(0, 3)).slice(0, 600); }
    batch = [];
    await sleep(1500);
  };
  for (const p of todo) { if (batch.length + p.products.length > 100) await flush(); batch.push(...p.products); }
  await flush();
  log.import = res;
  // характеристики: «Колір» = перелік кольорів усієї картки (спільний для групи), «Країна» і «Склад»
  if (!res.limited) {
    const rowBy = {}; rows.forEach((r) => { rowBy[r.sku] = r; });
    // артикули цього скрипта, яких ще немає у вивантаженні сайту (воно оновлюється раз на добу), — їхні кольори теж у переліку картки
    const gidByName = {}; rows.forEach((r) => { if (site.grp[r.sku] && !gidByName[gkey(r.name)]) gidByName[gkey(r.name)] = site.grp[r.sku]; });
    Object.keys(state.skus).forEach((sku) => { const r = rowBy[sku]; if (!r || site.grp[sku]) return; const gid = gidByName[gkey(r.name)]; if (gid) newCols[gid] = (newCols[gid] || []).concat([colorName(r.color)]); });
    const fx = []; const kcWant = {};
    for (const sku of Object.keys(state.skus)) {
      const gid = site.grp[sku] || (rowBy[sku] && gidByName[gkey(rowBy[sku].name)]); if (!gid) continue;
      const want = groupColors([...(site.gcol[gid] || []), ...(newCols[gid] || [])]);
      if (!want) continue;
      const st = state.skus[sku];
      if (st.ch === 1 && st.kc === want) continue;
      let sk = site.skl[sku] || "";
      if (!sk && rowBy[sku]) sk = parseDesc(((await talviPage(rowBy[sku].link)) || {}).desc).sklad || "";
      fx.push({ article: sku, characteristics: Object.assign({ kolr: { ua: want }, kranaVirobnik: { ua: "Україна" } }, sk ? { sklad: { ua: sk } } : {}) });
      kcWant[sku] = want;
      if (fx.length >= 1500) break;
    }
    let fixed = 0;
    for (let i = 0; i < fx.length; i += 100) {
      const part = fx.slice(i, i + 100);
      const j = await call("catalog/import", { token, products: part });
      if (j.status === "OK" || j.status === "WARNING") { part.forEach((x) => { state.skus[x.article].ch = 1; state.skus[x.article].kc = kcWant[x.article]; }); fixed += part.length; }
      else { res.errors.push("характеристики: " + j.status + " " + JSON.stringify(j.response || j.raw || "").slice(0, 160)); if (/429|limit/i.test(JSON.stringify(j.response || j.raw || ""))) res.limited = true; break; }
      await sleep(1500);
    }
    log.chars_fixed = fixed; log.chars_todo = fx.length;
    if (fx.length) log.chars_sample = fx.slice(0, 2).map((x) => x.article + ": " + x.characteristics.kolr.ua);
  }
  if (presUpd.length) {
    for (let i = 0; i < presUpd.length; i += 100) { const j = await call("catalog/import", { token, products: presUpd.slice(i, i + 100) }); if (j.status !== "OK" && j.status !== "WARNING") res.errors.push("наявність: " + j.status); }
  }

  // 5) перевірка: що реально стоїть у Horoshop
  await sleep(20000);
  const sent = todo.flatMap((p) => p.products);
  const chk = { ok: 0, missing: [], bad: [] };
  for (let i = 0; i < sent.length; i += 100) {
    const part = sent.slice(i, i + 100);
    const ex = await call("catalog/export", { token, expr: { article: part.map((x) => x.article) } });
    if (ex.status !== "OK" && ex.status !== "EMPTY") { chk.unverified = (chk.unverified || 0) + part.length; continue; }
    const got = {}; ((ex.response && ex.response.products) || []).forEach((p) => { got[p.article] = p; });
    part.forEach((x) => {
      const g = got[x.article];
      if (!g) { chk.missing.push(x.article); return; }
      const pres = g.presence && g.presence.value && g.presence.value.ua;
      const gch = g.characteristics || {};
      const chOk = !!(gch.kranaVirobnik && gch.kranaVirobnik.ua) && (!x.characteristics.sklad || !!(gch.sklad && gch.sklad.ua));
      if (!chOk) chk.nosklad = (chk.nosklad || 0) + 1;
      if (g.parent_article !== x.parent_article || Number(g.price) !== x.price || pres !== x.presence || !(g.images || []).length) chk.bad.push(x.article + " (parent " + g.parent_article + ", ціна " + g.price + ", " + pres + ", фото " + (g.images || []).length + ")");
      else { chk.ok++; state.skus[x.article] = Object.assign({ p: x.presence, t: Date.now(), ch: chOk ? 1 : 0 }, state.skus[x.article] && state.skus[x.article].kc ? { kc: state.skus[x.article].kc } : {}); }
      const gk = gch.kolr && gch.kolr.ua;
      if (gk && x.characteristics.kolr && gk !== x.characteristics.kolr.ua && !(state.skus[x.article] && state.skus[x.article].kc === gk)) chk.kolr = (chk.kolr || 0) + 1;
    });
  }
  presUpd.forEach((u) => { if (state.skus[u.article]) state.skus[u.article].p = u.presence; });
  log.verify = { ok: chk.ok, missing: chk.missing.length, bad: chk.bad.length, no_sklad: chk.nosklad || 0, kolr_mismatch: chk.kolr || 0, unverified: chk.unverified || 0, missing_ex: chk.missing.slice(0, 20), bad_ex: chk.bad.slice(0, 20) };
  log.cards = todo.map((p) => p.name + (p.existing ? " [+в наявну]" : " [нова]") + " — " + p.products.length);
  fs.writeFileSync(STATE, JSON.stringify(state));
  finish(log);
})().catch((e) => { console.log("talvi-new: помилка " + e.message); process.exitCode = 1; });

function finish(log) {
  fs.mkdirSync(path.dirname(DIAG), { recursive: true });
  fs.writeFileSync(DIAG, JSON.stringify(log, null, 1));
  if (!log.dry) {
    const h = readJson(HIST, []);
    h.unshift({ t: log.at, stop: log.stop, plan: log.plan, import: log.import && { sent: log.import.sent, errors: log.import.errors.length }, verify: log.verify, presence: log.presence_changes });
    fs.writeFileSync(HIST, JSON.stringify(h.slice(0, 200), null, 1));
  }
  const p = log.plan || {};
  console.log("Talvi новинки: " + (log.stop ? "СТОП — " + log.stop + ". " : "") + "нових карток " + (p.cards_new || 0) + ", поповнення наявних " + (p.cards_existing || 0) + ", артикулів " + (p.skus || 0) +
    ", чекають наявності " + (p.waiting_no_stock || 0) + ", без фото " + (p.no_photo || 0) +
    (log.import ? " | імпорт: надіслано " + log.import.sent + ", помилок " + log.import.errors.length : "") +
    (log.verify ? " | перевірка: ок " + log.verify.ok + ", немає " + log.verify.missing + ", розбіжність " + log.verify.bad : "") +
    " | наявність доданих раніше: змін " + (log.presence_changes || 0) +
    (log.chars_todo !== undefined ? " | «Колір»/характеристики: оновлено " + (log.chars_fixed || 0) + " з " + log.chars_todo : ""));
  if (log.import && log.import.errors.length) { console.log("ПОМИЛКИ: " + log.import.errors.join(" | ")); if (!log.import.limited) process.exitCode = 1; else console.log("Ліміт запитів API Horoshop на годину — решту зробить наступний запуск"); }
}
