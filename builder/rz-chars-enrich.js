"use strict";
// 14.12.2026 (Дмитро: «так, тільки треба знати напевне, щоб значення, які ти заповнив, Розетка змогла прийняти»).
// Після збірки rozetka.xml дописує фільтри Rozetka: Сезон, Зріст, Дитячий вік, Стать / Стать дитини, Вид тканини, Матеріал.
// Значення беруться ТІЛЬКИ з довідника категорії Rozetka (_data/rz-dict.json, зберігає rz-dict-dump.js)
// і пишуться з paramid + valueid — тоді Rozetka прив'язує їх напевно, без ручного зіставлення.
// Чого немає в довіднику категорії — не пишемо. Чужі (вже прив'язані) параметри не чіпаємо,
// крім однойменних з невалідним значенням (напр. Сезон «Весна/Осінь») — їх замінюємо на значення з довідника.
// DRY_RUN=1 — лише звіт.
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const RZ = path.join(ROOT, "rozetka.xml");
const DICT = path.join(ROOT, "_data", "rz-dict.json");
const DRY = process.env.DRY_RUN === "1";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unx = (s) => String(s || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
const low = (s) => String(s || "").toLowerCase().replace(/ʼ|’|`/g, "'");

function main() {
  if (!fs.existsSync(DICT) || !fs.existsSync(RZ)) { console.log("RZE пропуск: немає довідника або фіду"); return; }
  const dict = JSON.parse(fs.readFileSync(DICT, "utf8"));
  let x = fs.readFileSync(RZ, "utf8");
  const rzOf = {}; for (const m of x.matchAll(/<category id="(\d+)"[^>]*rz_id="(\d+)"/g)) rzOf[m[1]] = m[2];
  const stat = {}; const bump = (k) => (stat[k] = (stat[k] || 0) + 1);

  // значення довідника за назвою (без урахування регістру)
  const pick = (opt, val) => { if (!opt || val == null) return null; const v = low(val); for (const [n, id] of Object.entries(opt.vals)) if (low(n) === v) return { n, id }; return null; };

  const ageByHeight = (h) => h <= 50 ? ["Від народження", "1 місяць"] : h <= 56 ? ["1 місяць"] : h <= 62 ? ["3 місяці"] : h <= 68 ? ["6 місяців"] : h <= 74 ? ["9 місяців"]
    : h <= 80 ? ["1 рік"] : h <= 86 ? ["1.5 року"] : h <= 92 ? ["2 роки"] : h <= 98 ? ["3 роки"] : h <= 104 ? ["4 роки"] : h <= 110 ? ["5 років"] : h <= 116 ? ["6 років"]
    : h <= 122 ? ["7 років"] : h <= 128 ? ["8 років"] : h <= 134 ? ["9 років"] : h <= 140 ? ["10 років"] : [];
  const ageByHead = (c) => c <= 36 ? ["1 місяць"] : c <= 38 ? ["3 місяці"] : c <= 40 ? ["6 місяців"] : c <= 43 ? ["9 місяців"] : c <= 45 ? ["1 рік"] : c <= 47 ? ["1.5 року"]
    : c <= 49 ? ["2 роки"] : c <= 51 ? ["3 роки"] : c <= 53 ? ["5 років"] : c <= 55 ? ["8 років"] : [];
  const SEASON = [[/весна\s*\/\s*ос|демі|деми|демисез/i, "Демісезонний"], [/^лі?ето$|^літо$|літн|летн/i, "Літній"], [/^зима$|зимов|зимн/i, "Зимовий"]];
  const seasonFromText = (t) => /зимов|зимн|утеплен|на флісі|на хутрі|пухов|термо|овчин|синтепон|ізософт|холлофайбер/i.test(t) ? "Зимовий"
    : /демісез|демисез|демі\b/i.test(t) ? "Демісезонний" : /літн|летн|панам/i.test(t) ? "Літній" : null;
  const FABRIC = { "хлопок": "Бавовна", "бавовна": "Бавовна", "плащевка": "Плащівка", "вязання": "В'язка", "в'язання": "В'язка", "лен": "Льон", "хутро": "Штучне хутро",
    "трехнитка з начосом": "Тринитка начісна", "трьохнитка з начосом": "Тринитка начісна", "тринитка з начосом": "Тринитка начісна" };

  // 16.12.2026: Talvi «комбінований» -> справжній колір варіанта (з talvi-ukraine.com, _data/talvi-colors.json).
  // Rozetka відхиляла «Колір на фото не відповідає назві / характеристикам»: на фото один колір (крем, пудра…), а в назві «комбінований» і в фільтрі «Різнобарвний».
  // Принти та справді багатоколірні варіанти (нема в TV_COLOR) лишаються «комбінований».
  const TV_COLOR = {
    "Світла пудра": ["світло-пудровий", "светло-пудровый", ["Пудровий", "Рожевий"]], "Пудра": ["пудровий", "пудровый", ["Пудровий", "Рожевий"]],
    "Темна пудра": ["темно-пудровий", "темно-пудровый", ["Пудровий", "Рожевий"]], "Темна пудр": ["темно-пудровий", "темно-пудровый", ["Пудровий", "Рожевий"]],
    "Малина": ["малиновий", "малиновый", ["Малиновий", "Рожевий"]], "Крем": ["кремовий", "кремовый", ["Кремовий", "Молочний", "Бежевий"]],
    "Темна гірчиця": ["темно-гірчичний", "темно-горчичный", ["Гірчичний", "Жовтий"]], "Гірчиця": ["гірчичний", "горчичный", ["Гірчичний", "Жовтий"]],
    "Персик": ["персиковий", "персиковый", ["Персиковий"]], "Бузок": ["бузковий", "сиреневый", ["Бузковий", "Ліловий", "Фіолетовий"]],
    "Світлий бузок": ["світло-бузковий", "светло-сиреневый", ["Бузковий", "Ліловий", "Фіолетовий"]], "Орхідея": ["ліловий", "лиловый", ["Ліловий", "Фіолетовий", "Бузковий"]],
    "Кава": ["кавовий", "кофейный", ["Кавовий", "Коричневий"]], "Капучіно": ["капучино", "капучино", ["Капучино", "Сіро-коричневий", "Коричневий", "Сірий"]],
    "М'ята": ["м'ятний", "мятный", ["М'ятний", "Зелений"]], "Темна м'ята": ["темно-м'ятний", "темно-мятный", ["М'ятний", "Зелений"]],
    "Світлий джинс": ["світло-блакитний", "светло-голубой", ["Блакитний", "Синій"]], "Блакитний": ["блакитний", "голубой", ["Блакитний", "Синій"]],
    "Джинс": ["джинсовий", "джинсовый", ["Синій", "Блакитний"]], "Джинсовий меланж": ["джинсовий", "джинсовый", ["Синій", "Блакитний"]],
    "Темний джинс": ["темно-синій", "темно-синий", ["Темно-синій", "Синій"]], "Антрацит": ["антрацитовий", "антрацитовый", ["Графітовий", "Графіт", "Темно-сірий", "Чорний"]],
    "Фріза": ["рожевий", "розовый", ["Рожевий", "Пудровий"]], "Темна фріза": ["темно-рожевий", "темно-розовый", ["Рожевий", "Пудровий"]],
  };
  const tvMap = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "talvi-colors.json"), "utf8")).map || {}; } catch (e) { return {}; } })();
  const tvVar = {}; // offer id -> id варіанта Talvi (з vendorCode у prom.xml.gz, зібраного в цьому ж запуску)
  try { const pz = require("zlib").gunzipSync(fs.readFileSync(path.join(ROOT, "prom.xml.gz"))).toString("utf8");
    for (const m of pz.matchAll(/<offer id="(\d+)"[^>]*>([\s\S]*?)<\/offer>/g)) {
      const vc = (m[2].match(/<vendorCode>(?:<!\[CDATA\[)?\s*TALVI-\d+-(\d+)\s*(?:\]\]>)?<\/vendorCode>/) || [])[1]; if (!vc) continue; tvVar[m[1]] = vc;
      // запасне джерело для нових товарів: у назві Prom колір постачальника вже є («Афіна», крем, 80–86) — збігся з сайтом Talvi на всіх 707 перевірених
      const nu = (m[2].match(/<name_ua>(?:<!\[CDATA\[)?([^<\]]*)/) || [])[1] || ""; const pc = nu.match(/»(?:\s+unisex)?,\s*([^,]+),/);
      if (pc && !tvMap[vc]) tvMap[vc] = pc[1].trim().replace(/^./, (ch) => ch.toUpperCase());
    } } catch (e) { console.log("RZE Talvi-колір: prom.xml.gz не прочитано — " + e.message); }
  const tvNoColor = {};
  const tvColor = (attrs, body) => {
    if (!/Talvi комбінований/.test(body)) return body;
    const id = (attrs.match(/\bid="(\d+)"/) || [])[1]; const raw = tvMap[tvVar[id]];
    if (!raw) { bump("Talvi колір: нема на talvi-ukraine.com"); tvNoColor[id] = 1; return body; }
    const key0 = raw.replace(/^\(\d+\)\s*/, "").replace(/^[A-Za-z]{0,3}\d+[\d-]*\s+/, "").trim(); const key = Object.keys(TV_COLOR).find((k) => k.toLowerCase() === key0.toLowerCase()) || key0; const c = TV_COLOR[key];
    if (!c) { bump("Talvi колір: лишився комбінований (" + key + ")"); return body; }
    let nb = body.replace(/(<name_ua>[\s\S]*?Talvi )комбінований/, "$1" + c[0]).replace(/(<name>[\s\S]*?Talvi )комбинированный/, "$1" + c[1]);
    const cat = (body.match(/<categoryId>(\d+)/) || [])[1]; const g = dict[rzOf[cat]]; const opt = g && g["Колір"];
    let v = null; if (opt) for (const cand of c[2]) { v = pick(opt, cand); if (v) break; }
    const tag = v ? `<param name="Колір" paramid="${opt.id}" valueid="${v.id}">${esc(v.n)}</param>` : `<param name="Колір">${esc(c[2][0])}</param>`;
    nb = /<param name="Колір"/.test(nb) ? nb.replace(/<param name="Колір"[^>]*>[\s\S]*?<\/param>/, tag) : nb.replace(/\s*$/, "\n" + tag + "\n");
    bump("Talvi колір: " + key + (v ? "" : " (без valueid)"));
    return nb;
  };

  // 16.12.2026 (Дмитро: «подивися відхилені на розетка і виправ»): Rozetka відхилила «Колір товару на фото не відповідає назві /
  // характеристикам». Колір у назві й характеристиці — за фото картки (перевірено очима; фото = фото варіанта на talvi-ukraine.com).
  const PHOTO_COLOR = {
    "8572": ["пудровий", "пудровый", ["Пудровий", "Рожевий"]], "8482": ["пудровий", "пудровый", ["Пудровий", "Рожевий"]],
    "13050": ["пудровий", "пудровый", ["Пудровий", "Рожевий"]], "9525": ["молочний", "молочный", ["Молочний", "Білий"]],
    "9538": ["рожевий", "розовый", ["Рожевий", "Пудровий"]], "9533": ["рожевий", "розовый", ["Рожевий", "Пудровий"]],
    "9530": ["помаранчевий", "оранжевый", ["Помаранчевий"]], "9526": ["помаранчевий", "оранжевый", ["Помаранчевий"]],
    "8414": ["блакитний", "голубой", ["Блакитний"]], "11799": ["синій", "синий", ["Синій"]], "11041": ["бежевий", "бежевый", ["Бежевий"]],
    "9601": ["ліловий", "лиловый", ["Ліловий", "Бузковий"]], "8816": ["сливовий", "сливовый", ["Сливовий", "Фіолетовий"]],
    "8589": ["теракотовий", "терракотовый", ["Теракотовий", "Цегляний"]], "15422": ["кавовий", "кофейный", ["Кавовий", "Коричневий"]],
    "6097": ["темно-пудровий", "темно-пудровый", ["Пудровий"]],
  };
  // повні назви там, де колір стоїть не одразу після «Talvi» або RU-назва не перекладена
  const PHOTO_NAME = {
    "15422": ["Плед в'язаний бавовняний «Малюк» Talvi кавовий 80*100см", "Плед вязаный хлопковый «Малыш» Talvi кофейный 80*100см"],
    "6097": ["Комплект для дівчинки Talvi \"Освін\": шапка з помпоном на флісі і хомут темно-пудровий 50-52см", "Комплект для девочки Talvi \"Освин\": шапка с помпоном на флисе и хомут темно-пудровый 50-52см"],
  };
  const photoColor = (attrs, body) => {
    const id = (attrs.match(/\bid="(\d+)"/) || [])[1]; const c = PHOTO_COLOR[id]; if (!c) return body;
    let nb = body;
    const setName = (tag, val) => { nb = nb.replace(new RegExp("(<" + tag + ">(?:<!\\[CDATA\\[)?)[^<\\]]*?(\\s*\\(\\d+\\))?((?:\\]\\]>)?</" + tag + ">)"), (a, h, num, e) => h + val + (num || "") + e); };
    if (PHOTO_NAME[id]) { setName("name_ua", PHOTO_NAME[id][0]); setName("name", PHOTO_NAME[id][1]); }
    else {
      nb = nb.replace(/(<name_ua>(?:<!\[CDATA\[)?[^<\]]*?Talvi )[^\s<\]]+/, "$1" + c[0]);
      nb = nb.replace(/(<name>(?:<!\[CDATA\[)?[^<\]]*?Talvi )[^\s<\]]+/, "$1" + c[1]);
    }
    nb = nb.replace(/(<name>(?:<!\[CDATA\[)?[^<\]]*?), разноцветный/, "$1");
    const cat = (body.match(/<categoryId>(\d+)/) || [])[1]; const g = dict[rzOf[cat]]; const opt = g && g["Колір"];
    let v = null; if (opt) for (const cand of c[2]) { v = pick(opt, cand); if (v) break; }
    const tag = v ? `<param name="Колір" paramid="${opt.id}" valueid="${v.id}">${esc(v.n)}</param>` : `<param name="Колір">${esc(c[2][0])}</param>`;
    nb = /<param name="Колір"/.test(nb) ? nb.replace(/<param name="Колір"[^>]*>[\s\S]*?<\/param>/, tag) : nb.replace(/\s*$/, "\n" + tag + "\n");
    bump("колір за фото (відхилені Rozetka)" + (v ? "" : " — без valueid"));
    return nb;
  };

  let changed = 0;
  x = x.replace(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, (whole0, attrs, body0) => {
    const body = photoColor(attrs, tvColor(attrs, body0)); const whole = body === body0 ? whole0 : `<offer${attrs}>${body}</offer>`; if (body !== body0) changed++;
    const cat = (body.match(/<categoryId>(\d+)/) || [])[1]; const g = dict[rzOf[cat]]; if (!g) return whole;
    const params = {}, bound = {}; for (const m of body.matchAll(/<param name="([^"]+)"([^>]*)>([\s\S]*?)<\/param>/g)) { params[m[1].trim()] = unx(m[3]); if (/paramid=/.test(m[2])) bound[m[1].trim()] = 1; }
    const name = unx((body.match(/<name_ua>([\s\S]*?)<\/name_ua>/) || [])[1]) + " " + unx((body.match(/<name>([\s\S]*?)<\/name>/) || [])[1]);
    const adds = []; const repl = [];
    const want = (fname, candidates) => {
      const opt = g[fname]; if (!opt || opt.filter === "disable") return;
      if (bound[fname]) return; // вже прив'язано через paramid (напр. Зріст для групування) — не чіпаємо
      const cur = params[fname];
      if (cur != null && pick(opt, cur)) return; // вже валідне значення
      for (const c of candidates) { const v = pick(opt, c); if (v) { (cur != null ? repl : adds).push({ fname, opt, v }); bump(fname + (cur != null ? " (замінено)" : "")); return; } }
    };
    // Сезон
    { let s = null; const cur = params["Сезон"]; if (cur) for (const [re, v] of SEASON) if (re.test(cur)) { s = v; break; }
      if (!s) s = seasonFromText(name); if (s) want("Сезон", [s]); }
    // Зріст і Дитячий вік
    const size = params["Розмір"] || ""; const hm = g["Окружність голови"] ? null : size.match(/^(\d{2,3})(?:\s*[–-]\s*\d{2,3})?\s*(?:см)?$/i); const h = hm && +hm[1] >= 44 && +hm[1] <= 170 ? +hm[1] : null;
    if (h) want("Зріст", [String(h)]);
    if (g["Окружність голови"]) { const head = (params["Окружність голови"] || size).match(/\d{2}/); if (head) { const ag = ageByHead(+head[0]); want("Дитячий вік", ag); want("Вік", ag); } }
    else if (h) { const ag = ageByHeight(h); want("Дитячий вік", ag); want("Вік", ag); }
    // Стать
    { const t = low((params["Стать"] || "") + " " + name); const girl = /дівч|девоч/.test(t), boy = /хлопч|мальч/.test(t);
      if (girl !== boy) { want("Стать", [girl ? "Для дівчаток" : "Для хлопчиків"]); want("Стать дитини", [girl ? "Дівчинка" : "Хлопчик"]); } }
    // Вид тканини / Матеріал
    { const tt = low(params["Тип тканини"] || ""); const sk = low(params["Склад"] || "");
      const cands = []; if (tt) cands.push(FABRIC[tt] || params["Тип тканини"]);
      if (/^(100%\s*бавовна|бавовна\s*100%)$/.test(sk)) cands.push("Бавовна");
      if (cands.length) { want("Вид тканини", cands); want("Матеріал", cands); } }
    // 16.12.2026: Rozetka відхилила «Відсутній параметр для групування» — розмір «6–24 міс» не розпізнається як зріст.
    // Бренд лишаємо «Без бренду» (Дмитро: «лиши безбренд»). Зріст і вік — за нижньою межею розміру (6 міс ≈ 68 см).
    { const GROUP_FIX = { "15993": { "Зріст": "68", "Дитячий вік": "6 місяців" } };
      const gid = (attrs.match(/\bid="(\d+)"/) || [])[1]; const gf = GROUP_FIX[gid];
      if (gf) for (const k of Object.keys(gf)) want(k, [gf[k]]); }
    if (!adds.length && !repl.length) return whole;
    changed++;
    let nb = body;
    for (const r of repl) nb = nb.replace(new RegExp('<param name="' + r.fname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '"[^>]*>[\\s\\S]*?<\\/param>'), `<param name="${esc(r.fname)}" paramid="${r.opt.id}" valueid="${r.v.id}">${esc(r.v.n)}</param>`);
    const ins = adds.map((a) => `<param name="${esc(a.fname)}" paramid="${a.opt.id}" valueid="${a.v.id}">${esc(a.v.n)}</param>`).join("\n");
    nb = nb.replace(/\s*$/, "\n" + ins + "\n");
    return `<offer${attrs}>${nb}</offer>`;
  });
  // 28.12.2026 (Дмитро «так»): дорослим моделям Talvi не передаємо «Дитячий вік» — через нього Rozetka ставить їх у дитячі категорії
  try {
    const { offerAudience } = require("./talvi-audience"); const adultIds = JSON.parse(fs.readFileSync(require("path").join(__dirname, "..", "_data", "prom-adult-now.json"), "utf8"));
    let n = 0;
    x = x.replace(/<offer\b([^>]*)>[\s\S]*?<\/offer>/g, (o, at) => {
      const r = offerAudience(o); if (!r || !(r.a === "adult" || adultIds[(at.match(/\bid="([^"]+)"/) || [])[1]])) return o;
      const y = o.replace(/[ \t]*<param name="Дитячий вік"[^>]*>[\s\S]*?<\/param>\r?\n?/g, ""); if (y !== o) n++; return y;
    });
    console.log("RZE дорослі Talvi без «Дитячий вік»: " + n);
  } catch (e) { console.log("RZE дорослі Talvi: " + e.message); }
  console.log("RZE товарів змінено: " + changed + " | " + JSON.stringify(stat));
  if (!DRY) fs.writeFileSync(RZ, x);
}
main();
