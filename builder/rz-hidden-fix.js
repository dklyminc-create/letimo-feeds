"use strict";
// 22.12.2026 (Дмитро: «знайди усі причини і виправ їх в фідах для розетки»): картки, які модератор Rozetka приховав
// (763 шт., причини й коментарі з кабінету 22.12.2026). Запускається ПІСЛЯ rz-chars-enrich.js, змінює ЛИШЕ rozetka.xml.
// Що робить (тільки для id зі списку _data/rz-hidden.json, інші картки не чіпає — щоб не гнати активні на повторну перевірку):
//  1) описи RU/UA однакові за змістом: без блоків, яких немає в іншій мові, без обміну/доставки/бутика;
//  2) розмір і колір в описі — саме цієї картки, а не сусідньої з групи;
//  3) колір у назві, параметрі й описі — за фото (rz-hidden.json → color); назва RU — дослівний переклад UA;
//  4) зріст у параметрах (і в назві, де просив модератор);
//  5) фото: замість «асортименту» — фото того самого кольору постачальника з іншого розміру (photoFrom).
// DRY_RUN=1 — лише звіт.
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const RZ = process.env.RZ_FILE || path.join(ROOT, "rozetka.xml");
const CFG = path.join(ROOT, "_data", "rz-hidden.json");
const DICT = path.join(ROOT, "_data", "rz-dict.json");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const get = (b, t) => ((b.match(new RegExp("<" + t + ">(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</" + t + ">")) || [])[1] || "").trim();
const put = (b, t, v) => {
  const tag = "<" + t + "><![CDATA[" + v + "]]></" + t + ">";
  const re = new RegExp("<" + t + ">[\\s\\S]*?</" + t + ">");
  return re.test(b) ? b.replace(re, () => tag) : b.replace(/\s*$/, () => "\n" + tag + "\n");
};
const low = (s) => String(s || "").toLowerCase().replace(/ʼ|’|`/g, "'");

// описи: апостроф, загублений в експорті сайту («м якого»), тире в діапазонах («3 18 міс»), огріхи машинного перекладу
function cleanUa(d) {
  d = d.replace(/(["»])\s*Відворот закріплний/g, '$1</li><li>Відворот закріплений').replace(/Відворот закріплний/g, 'Відворот закріплений'); // «Тун Тун»: два пункти злиплись
  return d.replace(/(^|[^А-Яа-яІіЇїЄєҐґ'])([Мм]) (як(?:а|е|у|ий|ого|ої|ою|ій|их|і|о|ими|ому)?)(?![А-Яа-яІіЇїЄєҐґ])/g, "$1$2'$3")
    .replace(/(^|[^А-Яа-яІіЇїЄєҐґ'])([Вв]) (яз(?:ан|к)[а-яіїє]*)/g, "$1$2'$3")
    .replace(/([Вв]и?в|[Зз]в) (яз)/g, "$1'$2")
    .replace(/(\d) (\d+(?:,\d+)?) (міс|рок|рік|см|кг)/g, "$1–$2 $3");
}
function cleanRu(d) {
  if (!/[Оо]творот/.test(d)) d = d.replace(/(на ощупь как (?:&quot;|"|«)кашемир(?:&quot;|"|»)<\/li>)/, '$1<li>Отворот закреплен</li>');
  return d.replace(/какая хлопчатобумажная ткань/g, "мягкая хлопковая ткань").replace(/которое, не давит/g, "мягкое, не давит")
    .replace(/из которого, приятного/g, "из мягкого, приятного").replace(/(?:Мужчина|Человек|Мужик) (?=Midirik)/g, "Человечек ")
    .replace(/Привод:/g, "Повод:").replace(/а тепло не получается/g, "а тепло не выходит").replace(/Сладкий мишка/g, "Сладкий медвежонок")
    .replace(/(\d) (\d+(?:,\d+)?) (мес|год|лет|см|кг)/g, "$1–$2 $3");
}
const SHOP = /бутик|самовив|самовыв|нов(?:ою|ой|а|ая) пошт|нов(?:ой|ая) почт|доставк|обмін|обміня|обмен|поверн|вернем|возврат|напишіть нам|напишите нам/i;
function dropShop(d) {
  // блоки «Як обрати розмір» / «Часті запитання» є лише в одній мові -> модератор: «Опис та Опис (ua) не співпадають»
  d = d.replace(/<h3>\s*(?:Як (?:обрати|вибрати|підібрати) розмір|Как (?:выбрать|подобрать) размер|Часті запитання|Часто задаваемые вопросы)\s*<\/h3>\s*(?:<p\b[^>]*>[\s\S]*?<\/p>\s*)*/gi, "");
  return d.replace(/<(p|li)\b[^>]*>(?:(?!<\/\1>)[\s\S])*<\/\1>/gi, (b) => (SHOP.test(b.replace(/<[^>]+>/g, " ")) ? "" : b));
}
// Talvi: опис спільний на модель, тому «підійде на зріст 86–92 см» / «Вік: 12–18 міс» стоїть і в картці 98–104 -> модератор: «розмір в описі не відповідає».
// Прибираємо такі пункти в обох мовах за номером пункту (щоб RU і UA лишались однаковими).
const AGE_UA = /^\s*Вік\s*:|(?:Підійде|Підходить|Розрахован|Орієнтовно|Малюкам на|на вік)[^<]*\d|для (?:дівчаток|хлопчиків|дітей|малюків)[^<]*\d+\s*[–-]\s*\d+/i;
const AGE_RU = /^\s*Возраст\s*:|(?:Подойд[её]т|Подходит|Рассчитан|Ориентировочно|Малышам на|на возраст)[^<]*\d|для (?:девочек|мальчиков|детей|малышей)[^<]*\d+\s*[–-]\s*\d+/i;
function dropAge(du, dr) {
  const RE = /<li\b[^>]*>([\s\S]*?)<\/li>/g; const a = [...du.matchAll(RE)].map((m) => m[1]), b = [...dr.matchAll(RE)].map((m) => m[1]);
  if (a.length !== b.length) return [du, dr];
  const kill = new Set(); a.forEach((t, i) => { if (AGE_UA.test(t.replace(/<[^>]+>/g, "")) || AGE_RU.test(b[i].replace(/<[^>]+>/g, ""))) kill.add(i); });
  const cut = (d) => { let i = 0; return d.replace(RE, (m) => (kill.has(i++) ? "" : m)); };
  return [cut(du), cut(dr)];
}
const setLi = (d, label, val) => d.replace(new RegExp("(<li>\\s*)(?:<strong>)?\\s*(?:" + label + ")\\s*:\\s*(?:</strong>)?[\\s\\S]*?</li>", "g"), (a, h) => h + val + "</li>");
const setP = (d, label, val) => d.replace(new RegExp("(<p>\\s*<strong>\\s*(?:" + label + ")\\s*:\\s*</strong>)[^<]*</p>", "g"), (a, h) => h + " " + val + ".</p>");

function main() {
  if (!fs.existsSync(CFG) || !fs.existsSync(RZ)) { console.log("RZH пропуск: немає списку або фіду"); return; }
  const cfg = JSON.parse(fs.readFileSync(CFG, "utf8"));
  const dict = fs.existsSync(DICT) ? JSON.parse(fs.readFileSync(DICT, "utf8")) : {};
  let x = fs.readFileSync(RZ, "utf8");
  const before = (x.match(/<offer\b/g) || []).length;
  const ids = new Set(cfg.ids);
  const rzOf = {}; for (const m of x.matchAll(/<category id="(\d+)"[^>]*rz_id="(\d+)"/g)) rzOf[m[1]] = m[2];
  const pics = {}; const need = new Set(Object.values(cfg.photoFrom || {}));
  for (const m of x.matchAll(/<offer\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/offer>/g)) if (need.has(m[1])) pics[m[1]] = (m[2].match(/<picture>[\s\S]*?<\/picture>/) || [])[0];
  const st = {}; const bump = (k) => (st[k] = (st[k] || 0) + 1);

  const setParam = (b, name, candidates, plain) => {
    const g = dict[rzOf[get(b, "categoryId")]] || {}; const opt = g[name]; let tag = null;
    if (opt) for (const c of candidates) { const hit = Object.entries(opt.vals).find(([n]) => low(n) === low(c)); if (hit) { tag = `<param name="${name}" paramid="${opt.id}" valueid="${hit[1]}">${esc(hit[0])}</param>`; break; } }
    if (!tag) { if (plain == null) return b; tag = `<param name="${name}">${esc(plain)}</param>`; }
    const re = new RegExp('<param name="' + name + '"[^>]*>[\\s\\S]*?</param>');
    return re.test(b) ? b.replace(re, () => tag) : b.replace(/\s*$/, () => "\n" + tag + "\n");
  };

  x = x.replace(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, (whole, attrs, body) => {
    const id = (attrs.match(/\bid="([^"]+)"/) || [])[1]; if (!ids.has(id)) {
      // 22.12.2026: власний бренд LETIMO — RU-назва з подвоєним брендом («LETIMO, серый LETIMO 62 см») не збігається з UA -> модератор ховає. Правимо лише назву.
      if (!/^LETIMO/.test(get(body, "vendor"))) return whole;
      const r0 = get(body, "name"); const r1 = r0.replace(/LETIMO, ([^.]+?)\.? LETIMO/, "LETIMO $1").replace(/\.\s+LETIMO/, " LETIMO").replace("светлый беж", "бежевый").replace("«Мишка»", "«Медвежонок»").replace("«Зайка»", "«Зайчик»");
      if (r1 === r0) return whole; bump("LETIMO: RU-назва"); return `<offer${attrs}>${put(body, "name", r1)}</offer>`;
    }
    let b = body, ua = get(b, "name_ua"), ru = get(b, "name");
    const vendor = get(b, "vendor");
    // --- назва
    for (const [f, t] of cfg.nameUa) ua = ua.split(f).join(t);
    for (const [f, t] of cfg.nameRu) ru = ru.split(f).join(t);
    ua = ua.replace(/(unisex Talvi .*?\d) для (?:дівчинки|хлопчика)/, "$1"); ru = ru.replace(/(unisex Talvi .*?\d) для (?:девочки|мальчика)/, "$1");
    // чужі бренди/власний склад: RU будуємо з UA за словником (там RU-назви мали іншу структуру: «…, шоколадный. LETIMO 68 см»)
    for (const [f, t] of cfg.base) if (ua.startsWith(f)) {
      const rest = ua.slice(f.length); const m = rest.match(/^\s*(\S+)([\s\S]*)$/); const cr = m && cfg.colorRu[m[1]];
      if (cr) { ru = t + " " + cr + m[2].replace(/міс/g, "мес").replace(/роки/g, "года").replace(/років/g, "лет"); bump("RU-назва з UA"); }
      break;
    }
    const setColor = (n, c, lang) => {
      const re = lang === "ua" ? /(Talvi|MagBaby|Midirik|Findik|LETIMO|ЛІО|Без бренду)((?: «[^»]*»)?) [а-яіїєґ'’-]+/i : /(Talvi|MagBaby|Midirik|Findik|LETIMO|ЛІО|Без бренд[ау])((?: «[^»]*»)?) [а-яё-]+/i;
      return n.replace(re, (a, v, mod) => v + mod + " " + c);
    };
    const oldC = (ua.match(/(?:Talvi|Midirik|Findik|LETIMO|ЛІО|Без бренду)(?: «[^»]*»)? ([а-яіїєґ'’-]+)/i) || [])[1];
    const c = (cfg.color[id]) || (cfg.colorByName[oldC] && cfg.colorByNameIds.includes(id) ? cfg.colorByName[oldC] : null);
    if (c) { ua = setColor(ua, c[0], "ua"); ru = setColor(ru, c[1], "ru"); b = setParam(b, "Колір", c[2], c[2][0]); bump("колір за фото"); }
    else { const pc = (b.match(/<param name="Колір">([^<]*)<\/param>/) || [])[1]; if (pc) b = setParam(b, "Колір", [pc.replace(/&#39;/g, "'")], null); } // прив'язка до довідника
    if (cfg.size && cfg.size[id]) { b = b.replace(/<param name="Розмір"[^>]*>[^<]*<\/param>/, () => '<param name="Розмір">' + esc(cfg.size[id]) + "</param>"); bump("розмір від Дмитра"); }
    // --- зріст
    const h = cfg.height[id];
    if (h) {
      if (h.name && ua.indexOf(h.name) < 0) { const add = (n) => (/\(\d+\)\s*$/.test(n) ? n.replace(/\s*(\(\d+\))\s*$/, " " + h.name + " $1") : n + " " + h.name); ua = add(ua); ru = add(ru); }
      b = setParam(b, "Зріст", h.v, h.v[0]); bump("зріст");
    } else if (!/<param name="Зріст"/.test(b)) {
      const sz = (b.match(/<param name="Розмір"[^>]*>([^<]*)</) || [])[1] || ""; const g = dict[rzOf[get(b, "categoryId")]] || {};
      const m = sz.match(/^(\d{2,3})(?:\s*[–-]\s*(\d{2,3}))?\s*(?:см)?\s*(?:\(\d.*\))?$/);
      if (m && !g["Окружність голови"] && +m[1] >= 50 && +m[1] <= 170 && !/шапк|комплект.*шапк|манішк|хомут|пов'язк|шолом/i.test(ua)) { b = setParam(b, "Зріст", [m[1]], m[1]); bump("зріст з розміру"); }
    }
    // --- фото
    const pf = (cfg.photoFrom || {})[id];
    if (pf && pics[pf]) { let k = 0; b = b.replace(/<picture>[\s\S]*?<\/picture>\s*/g, () => (k++ === 0 ? pics[pf] + "\n" : "")); bump("фото свого кольору"); }
    if ((cfg.photoSwap || []).includes(id) && /м яка/.test(get(body, "description_ua"))) { // «м яка» — ознака ще не обробленої картки (щоб повторний запуск не міняв фото назад)
       const ps = b.match(/<picture>[\s\S]*?<\/picture>/g) || []; if (ps.length > 1) { let k = 0; const o = [ps[1], ps[0], ...ps.slice(2)]; b = b.replace(/<picture>[\s\S]*?<\/picture>/g, () => o[k++]); bump("головне — повне фото"); } }
    // --- опис
    let du = get(b, "description_ua"), dr = get(b, "description");
    if (!dr) for (const [key, t] of Object.entries(cfg.descRu)) if (ua.indexOf(key) >= 0) { dr = t; bump("опис RU додано"); }
    du = cleanUa(dropShop(du)); dr = cleanRu(dropShop(dr));
    const strip = (n) => n.replace(/\s*\(\d+\)\s*$/, "");
    const cu = (ua.match(/(?:Talvi|MagBaby|Midirik|Findik|LETIMO|ЛІО|Без бренду)(?: «[^»]*»| з рюшею)? ([а-яіїєґ'’-]+)/i) || [])[1];
    const cr = (ru.match(/(?:Talvi|MagBaby|Midirik|Findik|LETIMO|ЛІО|Без бренд[ау])(?: «[^»]*»| с рюшей)? ([а-яё-]+)/i) || [])[1];
    const size = ((b.match(/<param name="Розмір"[^>]*>([^<]*)</) || [])[1] || "").replace(/^-$/, "").replace(/(\d)\s*см$/, "$1 см");
    const sizeRu = size.replace(/міс/g, "мес").replace(/роки/g, "года").replace(/років/g, "лет").replace("Універсальний", "Универсальный").replace("дитячі", "детский");
    if (vendor === "Talvi" && /від українського бренду Talvi/.test(du)) {
      const bu = ua.split(/\s*Talvi/)[0].trim(), br = ru.split(/\s*Talvi/)[0].trim();
      du = du.replace(/<strong>[\s\S]*?<\/strong>\s*від українського бренду/, () => "<strong>" + bu + "</strong> від українського бренду");
      dr = dr.replace(/<strong>[\s\S]*?<\/strong>\s*от украинского бренда/, () => "<strong>" + br + "</strong> от украинского бренда");
      [du, dr] = dropAge(du, dr);
      if (cu) { du = setLi(du, "Кольори|Колір", "Колір: " + cu); }
      if (cr) { dr = setLi(dr, "Цвета|Цвет", "Цвет: " + cr); }
      if (size) {
        du = setLi(du, "Розмір(?:и)? \\(обхват голови\\)", "Розмір (обхват голови): " + size); dr = setLi(dr, "Размер(?:ы)? \\((?:обхват|охват) головы\\)", "Размер (обхват головы): " + sizeRu);
        du = setLi(du, "Розміри", "Розмір: " + size); dr = setLi(dr, "Размеры", "Размер: " + sizeRu);
      }
    } else if (vendor !== "MagBaby") {
      if (/Малюнок \/ колір/.test(du)) {
        du = du.replace(/<p><strong>[\s\S]*?<\/strong><\/p>/, () => "<p><strong>" + strip(ua) + ".</strong></p>"); dr = dr.replace(/<p><strong>[\s\S]*?<\/strong><\/p>/, () => "<p><strong>" + strip(ru) + ".</strong></p>");
      }
      if (cu) { du = setLi(du, "Малюнок / колір|Колір", "<strong>Колір:</strong> " + cu); du = setP(du, "Колір", cu); }
      if (cr) { dr = setLi(dr, "Рисунок\\s*/\\s*цвет|Цвет", "<strong>Цвет:</strong> " + cr); dr = setP(dr, "Цвет", cr); }
      if (size) { du = setLi(du, "Розмір|Розміри", "<strong>Розмір:</strong> " + size); dr = setLi(dr, "Размер|Размеры", "<strong>Размер:</strong> " + sizeRu); }
      if (size) { du = du.replace(/(<strong>Розміри?:<\/strong>)[^<]*?(Колір)/, (a, p, q) => p + " " + size + ". " + q); dr = dr.replace(/(<strong>Размеры?:<\/strong>)[^<]*?(Цвет)/, (a, p, q) => p + " " + sizeRu + ". " + q); }
    }
    if (cfg.size && cfg.size[id] && !/<strong>Розмір:/.test(du)) { // пункт про розмір в обох мовах
      du = du.replace(/<\/ul>(?![\s\S]*<\/ul>)/, () => "<li><strong>Розмір:</strong> " + cfg.size[id] + "</li></ul>"); dr = dr.replace(/<\/ul>(?![\s\S]*<\/ul>)/, () => "<li><strong>Размер:</strong> " + cfg.size[id] + "</li></ul>");
    }
    b = put(b, "name_ua", ua); b = put(b, "name", ru); b = put(b, "description_ua", du); if (dr) b = put(b, "description", dr);
    // --- 24.12.2026: Rozetka скасувала заявку №4923070 — «параметр продубльовано з різними значеннями».
    // Розмір і Зріст / Окружність голови — той самий розмір двома параметрами (86–92 і 86). Лишаємо один, прив'язаний до довідника, з обома межами.
    {
      const szp = ((b.match(/<param name="Розмір"[^>]*>([^<]*)</) || [])[1] || "").trim(); const g = dict[rzOf[get(b, "categoryId")]] || {};
      const rng = szp.match(/^(\d{2,3})\s*[–-]\s*(\d{2,3})(?:\s*см)?(?:\s*\(.*\))?$/); const hp = b.match(/<param name="Зріст" paramid="(\d+)"[^>]*>([^<]*)<\/param>/);
      if (rng && hp && !/,/.test(hp[2]) && g["Зріст"]) {
        const v = [rng[1], rng[2]].map((n) => [n, g["Зріст"].vals[n]]).filter((q) => q[1]);
        if (v.length === 2) { b = b.replace(hp[0], () => `<param name="Зріст" paramid="${hp[1]}" valueid="${v.map((q) => q[1]).join(", ")}">${v.map((q) => q[0]).join(", ")}</param>`); bump("зріст: обидві межі"); }
      }
      if (/<param name="Зріст">/.test(b) && szp) { // категорія без «Зросту» в довіднику: діапазон тримаємо в «Розмірі», одиночний розмір — у «Зрості»
        const drop = rng && !cfg.height[id] ? "Зріст" : "Розмір"; b = b.replace(new RegExp('<param name="' + drop + '"[^>]*>[^<]*</param>\\s*'), ""); bump("дубль «" + drop + "» прибрано");
      } else if (/<param name="(?:Зріст|Окружність голови)" paramid=/.test(b)) { const b1 = b.replace(/<param name="Розмір"[^>]*>[^<]*<\/param>\s*/, ""); if (b1 !== b) { b = b1; bump("дубль «Розмір» прибрано"); } }
    }
    if (b !== body) bump("карток змінено");
    return `<offer${attrs}>${b}</offer>`;
  });
  const after = (x.match(/<offer\b/g) || []).length;
  console.log("RZH " + JSON.stringify(st) + " | товарів " + before + " -> " + after);
  if (after !== before) { console.log("RZH: кількість товарів змінилась — не записую"); return; }
  if (process.env.DRY_RUN !== "1") fs.writeFileSync(process.env.RZ_OUT || RZ, x);
}
main();
