"use strict";
// 19.12.2026 (Дмитро: «синхронізувати наявність MagBaby і ДоРечі на сайті»).
// Дроп MagBaby і ДоРечі: наявність на сайті letimo.com.ua = наявність у постачальника.
// Джерело правди — готовий фід Prom (prom.xml.gz), де вже застосовано правила постачальників:
//   MagBaby — залишки кабінету MagBaby; ДоРечі — фід ДоРечі + онлайн-прайс («є» → в наявності, «немає»/«очікується» → ні).
// Власний склад (артикули з KeyCRM, _data/keycrm-skus.json) НЕ чіпаємо — його веде builder/site-own-presence.js.
// Товари, яких немає у фіді Prom, НЕ чіпаємо (нічого не вгадуємо).
// Пробний режим за замовчуванням: лише звіт _data/site-drop-presence-report.json.
// Бойовий — файл _data/site-drop-presence-live.txt з «1». Журнал змін для відкату — _data/site-drop-presence-log.json.
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const ROOT = path.join(__dirname, "..");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const LIVE_F = path.join(ROOT, "_data", "site-drop-presence-live.txt");
const LIVE_V = fs.existsSync(LIVE_F) ? fs.readFileSync(LIVE_F, "utf8").trim() : "";
const LIVE = LIVE_V === "1" || LIVE_V === "off"; // "1" — в обидва боки (Дмитро 19.12.2026 погодив), "off" — лише знімати
const REPORT = path.join(ROOT, "_data", "site-drop-presence-report.json");
const LOG = path.join(ROOT, "_data", "site-drop-presence-log.json");
const IN = "В наявності", OUT = "Немає в наявності";
const MAX_CHANGE_SHARE = 0.25; // запобіжник: змінюється >25% знайдених товарів за раз — це збій даних, нічого не пишемо
const VENDORS = { MagBaby: 1, "ДоРечі": 1 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(fn, body) {
  for (let a = 0; a < 3; a++) {
    const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const t = await r.text();
    try { return JSON.parse(t); } catch (e) { if (a === 2) throw new Error("Horoshop " + fn + " HTTP " + r.status + ": " + t.slice(0, 150)); await sleep(3000); }
  }
}
let TOKEN = null, TOKEN_AT = 0;
async function token() {
  if (TOKEN && Date.now() - TOKEN_AT < 480000) return TOKEN;
  const j = await call("auth", { login: LOGIN, password: PASS });
  if (j.status !== "OK") throw new Error("Horoshop auth: " + j.status);
  TOKEN = j.response.token; TOKEN_AT = Date.now(); return TOKEN;
}
function presText(p) {
  const v = p && p.presence; if (v == null) return "";
  if (typeof v === "string") return v.trim();
  const t = v.value || v.title || v.ua || "";
  return String(typeof t === "object" ? (t.ua || t.uk || "") : t).trim();
}

(async () => {
  if (!LOGIN || !PASS) { console.log("Дроп-наявність: HS_LOGIN / HS_PASSWORD не задано — пропускаю"); return; }
  let own = new Set();
  try { own = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "keycrm-skus.json"), "utf8")).own.map(String)); } catch (e) {}
  if (own.size < 100) { console.log("Дроп-наявність: немає списку власного складу KeyCRM — нічого не роблю"); return; }

  // Що каже постачальник (через фід Prom)
  const feed = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "prom.xml.gz"))).toString("utf8");
  const want = new Map(), vend = new Map(), name = new Map();
  const re = /<offer\b([^>]*)>([\s\S]*?)<\/offer>/g; let m;
  while ((m = re.exec(feed))) {
    const b = m[2];
    const v = ((b.match(/<vendor>(?:<!\[CDATA\[)?\s*([^<\]]*)/) || [])[1] || "").trim();
    if (!VENDORS[v]) continue;
    const vc = ((b.match(/<vendorCode>(?:<!\[CDATA\[)?\s*([^<\]\s]+)/) || [])[1] || "").trim();
    if (!vc || own.has(vc)) continue;
    want.set(vc, /available="true"/.test(m[1]) ? IN : OUT); vend.set(vc, v);
    name.set(vc, ((b.match(/<name_ua>(?:<!\[CDATA\[)?([^<\]]+)/) || [])[1] || "").slice(0, 70));
  }
  if (want.size < 500) { console.log("Дроп-наявність: у фіді Prom лише " + want.size + " дропових MagBaby/ДоРечі — схоже на збій, нічого не роблю"); process.exitCode = 1; return; }

  // Що стоїть на сайті
  const arts = [...want.keys()], cur = new Map();
  for (let i = 0; i < arts.length; i += 100) {
    let j;
    for (let a = 0; a < 5; a++) { // 19.12.2026: Horoshop інколи відповідає HTTP_ERROR — повторюємо з паузою
      j = await call("catalog/export", { token: await token(), expr: { article: arts.slice(i, i + 100) }, limit: 500 });
      if (j.status !== "HTTP_ERROR") break;
      console.log("Дроп-наявність: export HTTP_ERROR на партії " + i + ", повтор " + (a + 1)); await sleep(10000 * (a + 1));
    }
    if (j.status === "OK") (j.response.products || []).forEach((p) => { if (p.article) cur.set(String(p.article).trim(), presText(p)); });
    else if (j.status !== "EMPTY") throw new Error("Horoshop export: " + j.status + " " + JSON.stringify(j.response || {}).slice(0, 200));
  }

  const upd = [], stat = {};
  cur.forEach((now, a) => {
    const w = want.get(a); if (!w || now === w) return;
    upd.push({ article: a, presence: w, was: now, vendor: vend.get(a), name: name.get(a) });
    const k = vend.get(a) + (w === OUT ? " → зняти" : " → повернути"); stat[k] = (stat[k] || 0) + 1;
  });
  const wasStat = {}; upd.forEach((u) => { const k = u.vendor + " | було «" + u.was + "» → «" + u.presence + "»"; wasStat[k] = (wasStat[k] || 0) + 1; });
  console.log("Дроп-наявність: розклад " + JSON.stringify(wasStat));
  const rep = { wasStat, at: new Date().toISOString(), live: LIVE, inFeed: want.size, onSite: cur.size, changes: upd.length, byType: stat,
    sampleOff: upd.filter((u) => u.presence === OUT).slice(0, 25), sampleOn: upd.filter((u) => u.presence === IN).slice(0, 25) };
  fs.writeFileSync(REPORT, JSON.stringify(rep, null, 1));
  console.log("Дроп-наявність: у фіді " + want.size + ", на сайті знайдено " + cur.size + ", змінити " + upd.length + " " + JSON.stringify(stat));

  if (cur.size && upd.length > Math.max(20, cur.size * MAX_CHANGE_SHARE)) {
    console.log("ЗАПОБІЖНИК: змін " + upd.length + " з " + cur.size + " — нічого не пишу"); process.exitCode = 1; return;
  }
  if (!LIVE) { console.log("Пробний режим — на сайт нічого не записано"); return; }
  const todo = LIVE_V === "off" ? upd.filter((u) => u.presence === OUT) : upd;
  console.log("Дроп-наявність: режим " + LIVE_V + ", до запису " + todo.length);
  if (!todo.length) return;
  let sent = 0; const errors = [];
  for (let i = 0; i < todo.length; i += 100) {
    const part = todo.slice(i, i + 100);
    const j = await call("catalog/import", { token: await token(), products: part.map((u) => ({ article: u.article, presence: u.presence })) });
    if (j.status !== "OK" && j.status !== "WARNING") { errors.push(j.status + " " + JSON.stringify(j.response || {}).slice(0, 200)); continue; }
    sent += part.length;
  }
  let log = []; try { log = JSON.parse(fs.readFileSync(LOG, "utf8")); } catch (e) {}
  log.push({ at: new Date().toISOString(), changes: todo.map((u) => [u.article, u.was, u.presence]) });
  fs.writeFileSync(LOG, JSON.stringify(log.slice(-200)));
  console.log("Дроп-наявність: записано " + sent + (errors.length ? "; помилки: " + errors.slice(0, 5).join(" | ") : ""));
  if (errors.length) process.exitCode = 1;
})().catch((e) => { console.log("Дроп-наявність: помилка — " + e.message); process.exitCode = 1; });
