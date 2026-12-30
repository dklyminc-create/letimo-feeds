"use strict";
// 14.12.2026 (Дмитро: «повнота наповнення карток — наш пріоритет; знайди довідник по заповненню характеристик і зроби правильно, і надалі так і роби»).
// Офіційні правила Prom (support.prom.ua «Як заповнити характеристики товару»): характеристика з імпорту потрапляє
// в «Характеристики категорії» (фільтри каталогу) лише якщо НАЗВА, ЗНАЧЕННЯ, ТИП і ОДИНИЦЯ збігаються з довідником
// категорії; інакше вона стає «користувацькою» і у фільтри не йде. Країна виробника — окремий тег <country>.
// Довідник: _data/prom-dict.json — експорт «Товари та послуги → Категорії → Експорт характеристик» для кожної
// категорії Prom, де є наші товари (+ відповідність артикул → категорія Prom з кабінету).
// Що робить після збірки prom.xml.gz:
//  1) значення наших характеристик, яких немає в довіднику, переводить у точне значення довідника (Унисекс → Унісекс,
//     «Весна/Осень» → «Весна/Осінь», «46–48 см» → «46-48 см.» тощо) — тільки якщо відповідник однозначний;
//  2) дописує відсутні: Стать, Колір (з «Відтінок»), Сезон, Розмір за зростом, Розмір дитячих шапок, Вікова група,
//     Вид виробу, Тип тканини — лише значеннями з довідника категорії;
//  3) нову характеристику додає лише якщо її отримують УСІ різновиди групи (інакше Prom відкидає різновид);
//  4) <country> з нашої «Країна виробник», якщо тегу ще немає.
// Чого немає в довіднику — не пишемо. DRY_RUN=1 — лише звіт.
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const ROOT = path.join(__dirname, "..");
const GZ = path.join(ROOT, "prom.xml.gz");
const DICT = path.join(ROOT, "_data", "prom-dict.json");
// 22.12.2026: групи, які в кабінеті стоять у дорослих категоріях; тут лише portal_category_id, параметри різновидів не чіпаємо
let ADULT_CATS = {}; try { ADULT_CATS = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "prom-adult-cats.json"), "utf8")).groups || {}; } catch (e) {}
const DRY = process.env.DRY_RUN === "1";

const unx = (s) => String(s || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim();
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const low = (s) => String(s || "").toLowerCase().replace(/[ʼ’`]/g, "'").replace(/ё/g, "е").trim();
const key = (s) => low(s).replace(/[–—]/g, "-").replace(/\s*см\.?/g, "").replace(/[\s.]/g, "");
const SYN = { "унисекс": "Унісекс", "для девочек": "Для дівчаток", "для мальчиков": "Для хлопчиків", "весна/осень": "Весна/Осінь",
  "лето": "Літо", "демисезон": "Демісезон", "демі": "Демісезон", "всесезон": "Всесезонний", "всесезонный": "Всесезонний", "зима": "Зима",
  "хлопок": "Бавовна", "плащевка": "Плащівка", "вязання": "В'язання", "в'язка": "В'язання", "лен": "Льон",
  "трехнитка з начосом": "Тринитка", "трехнитка": "Тринитка" };

function main() {
  if (!fs.existsSync(DICT) || !fs.existsSync(GZ)) { console.log("PCE пропуск: немає довідника або фіду"); return; }
  const { dict, map } = JSON.parse(fs.readFileSync(DICT, "utf8"));
  let KD = {}; try { KD = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "kd-chars.json"), "utf8")).m || {}; } catch (e) {}
  let x = zlib.gunzipSync(fs.readFileSync(GZ)).toString("utf8");
  const stat = {}; const bump = (k, n = 1) => (stat[k] = (stat[k] || 0) + n);
  const pick = (attr, cand) => { // точне значення довідника для кандидата
    if (!attr || cand == null || cand === "") return null;
    const vals = Object.keys(attr.v || {}).filter(Boolean);
    const c = String(cand).trim(); if (vals.includes(c)) return c;
    const s = SYN[low(c)]; if (s && vals.includes(s)) return s;
    const lc = low(c); const byLow = vals.filter((v) => low(v) === lc); if (byLow.length === 1) return byLow[0];
    const kc = key(c); const byKey = vals.filter((v) => key(v) === kc); if (byKey.length === 1) return byKey[0];
    return null;
  };
  const isSel = (a) => a && /select/.test(a.t);

  // 1-й прохід: розбір офферів, категорія групи
  const offers = []; const gcat = {}; const ccat = {}; // ccat — категорія групи в кабінеті Prom (з map), навіть без довідника
  for (const m of x.matchAll(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g)) {
    const attrs = m[1], body = m[2];
    const id = (attrs.match(/\bid="([^"]+)"/) || [])[1]; const gid = (attrs.match(/group_id="([^"]+)"/) || [])[1] || "s" + id;
    const vc = unx((body.match(/<vendorCode>([\s\S]*?)<\/vendorCode>/) || [])[1]);
    const pc = (body.match(/<portal_category_id>(\d+)/) || [])[1];
    if (map[vc]) gcat[gid] = String(map[vc]); else if (!gcat[gid] && pc && dict[pc]) gcat[gid] = pc;
    if (map[vc]) ccat[gid] = String(map[vc]);
    offers.push({ start: m.index, len: m[0].length, attrs, body, gid });
  }
  // 14.12.2026: ДоРечі перегрупував різновиди у своєму фіді, і Prom відкидає їх («Основний товар групи різновидів із кабінету
  // не відповідає основному товару групи з файлу»). Де основний товар групи з кабінету є у фіді — переводимо в його групу;
  // де його у фіді вже немає — прибираємо group_id (довідка Prom: так різновид імпортується окремою позицією).
  const GROUP_TO = { "DR-2082": "DR-2081", "DR-2009-48": "DR-2009-38" };
  const UNGROUP = new Set(["DR-2118-80", "DR-2118-86", "DR-1958-92"]);
  const gidByVc = {}; offers.forEach((o) => { const vc = unx((o.body.match(/<vendorCode>([\s\S]*?)<\/vendorCode>/) || [])[1]); o.vc = vc; const g = (o.attrs.match(/group_id="([^"]+)"/) || [])[1]; if (g) gidByVc[vc] = g; });
  offers.forEach((o) => {
    if (GROUP_TO[o.vc] && gidByVc[GROUP_TO[o.vc]]) { o.attrs = o.attrs.replace(/group_id="[^"]+"/, 'group_id="' + gidByVc[GROUP_TO[o.vc]] + '"'); o.gid = gidByVc[GROUP_TO[o.vc]]; o.force = 1; o.after = GROUP_TO[o.vc]; bump("ДоРечі: переведено в групу кабінету"); }
    else if (UNGROUP.has(o.vc) && /group_id=/.test(o.attrs)) { o.attrs = o.attrs.replace(/\s*group_id="[^"]+"/, ""); o.gid = "s" + o.vc; o.force = 1; bump("ДоРечі: окрема позиція"); }
  });
  // 16.12.2026 (Дмитро: «так, тільки щоб фід не поламався»): розділення унісекс-груп за кольором на «для дівчаток» / «для хлопчиків».
  // У кабінеті Prom різновид від групи не від'єднати, тому за довідкою Prom («Як полагодити поламані різновиди») у два кроки:
  //  phase "ungroup" — прибираємо group_id у відібраних різновидів → імпорт робить їх окремими товарами;
  //  phase "regroup" — даємо їм спільний новий group_id (основний — "main", першим у групі) і категорію "cat".
  // Конфіг: _data/prom-split.json. Решта групи лишається як є, зі своїм основним товаром.
  { let SPLIT = {}; try { SPLIT = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "prom-split.json"), "utf8")).groups || {}; } catch (e) {}
    offers.forEach((o) => {
      const s = SPLIT[o.gid]; if (!s) return;
      const nm = unx((o.body.match(/<name_ua>([\s\S]*?)<\/name_ua>/) || [])[1]) || unx((o.body.match(/<name>([\s\S]*?)<\/name>/) || [])[1]);
      if (!new RegExp(s.match, "i").test(nm) || (s.not && new RegExp(s.not, "i").test(nm))) return;
      if (s.phase === "ungroup") { o.attrs = o.attrs.replace(/\s*group_id="[^"]+"/, ""); o.gid = "s" + (o.attrs.match(/\bid="([^"]+)"/) || [])[1]; bump("розділення " + s.name + ": окремий товар"); }
      else if (s.phase === "regroup") { o.attrs = o.attrs.replace(/group_id="[^"]+"/, 'group_id="' + s.new_group + '"'); o.gid = String(s.new_group); bump("розділення " + s.name + ": нова група"); }
      else return;
      o.force = 1; if (s.cat) { ccat[o.gid] = String(s.cat); if (dict[String(s.cat)]) gcat[o.gid] = String(s.cat); }
    });
    // у новій групі основний товар (s.main) має йти першим: кладемо його в map — крок «основний товар кабінету першим у групі» внизу переставить
    for (const s of Object.values(SPLIT)) if (s.phase === "regroup" && s.main && s.cat) map[s.main] = Number(s.cat); }
  // 17.12.2026 (Дмитро: «колір кофти на дитині має бути таким, яким виконана річ», на хлопчачих — хлопчик): у Монно і Реймі фото
  // моделі скрізь було одне й те саме (дівчинка в молочному). Згенеровані нові кадри лежать в img/prom-fix/. Конфіг: _data/prom-photos.json.
  // Правило: група + колір → перша фото (товар на білому) лишається, решта замінюється на models (за порядком). first_from_size — перша
  // фото беремо з варіанта цього розміру (де на сайті фото першого кадру не того кольору). Якщо немає файлу конфігу — нічого не робить.
  { let PH = []; try { PH = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "prom-photos.json"), "utf8")).rules || []; } catch (e) {}
    const picsOf = (b) => [...b.matchAll(/<picture>([\s\S]*?)<\/picture>/g)].map((z) => z[1]);
    const pvOf = (b, n) => unx((b.match(new RegExp('<param name="' + n + '"[^>]*>([\\s\\S]*?)<\\/param>')) || [])[1]);
    const szOf = (b) => unx((b.match(/<param name="Розмір"[^>]*>([\s\S]*?)<\/param>/) || [])[1]);
    // 17.12.2026: у сирому вході колір може бути і в «Відтінок», і в «Колір» (різні значення, напр. Колір «Сірий» + Відтінок «Світло-сірий»);
    // раніше брався перший за порядком і 41 різновид Монно не збігся з правилом. Спершу шукаємо за «Відтінок», потім за «Колір».
    const nc = (x) => String(x || "").toLowerCase().replace(/[\s\-‐‑–—]+/g, "").replace(/[ʼ'’`]/g, "").replace(/ё/g, "е");
    const ruleOf = (o) => { const sh = pvOf(o.body, "Відтінок"), ko = pvOf(o.body, "Колір");
      return PH.find((q) => String(q.group) === String(o.gid) && sh && nc(q.col) === nc(sh)) || PH.find((q) => String(q.group) === String(o.gid) && ko && nc(q.col) === nc(ko))
        // 17.12.2026: правило без поля col діє на всю групу (взуття Apawwa без кольору в параметрах; додаткові кадри до єдиного фото)
        || PH.find((q) => String(q.group) === String(o.gid) && !q.col) || null; };
    const rl = offers.map(ruleOf);
    { const un = {}; offers.forEach((o, i) => { if (rl[i] || !PH.some((q) => String(q.group) === String(o.gid))) return; const k = o.gid + " | Відтінок=" + pvOf(o.body, "Відтінок") + " | Колір=" + pvOf(o.body, "Колір"); un[k] = (un[k] || 0) + 1; });
      const ks = Object.keys(un); console.log("PHOTO-RULES: без правила " + ks.length + " комбінацій кольору" + (ks.length ? ": " + ks.map((k) => k + " ×" + un[k]).join("; ") : "")); }
    const orig = offers.map((o) => ({ gid: o.gid, sz: szOf(o.body), pics: picsOf(o.body) }));
    offers.forEach((o, i) => {
      const r = rl[i]; if (!r) return;
      const old = orig[i].pics; let first = r.keep_first === false ? [] : old.slice(0, 1);
      if (r.first_from_size && (!r.first_for_sizes || r.first_for_sizes.includes(orig[i].sz))) { const j = offers.findIndex((q, k) => rl[k] === r && orig[k].gid === orig[i].gid && orig[k].sz === r.first_from_size); const src = j >= 0 ? orig[j] : null; if (src && src.pics[0]) first = [src.pics[0]]; }
      const next = first.concat(r.models);
      const blk = next.map((u) => "<picture>" + u + "</picture>").join("\n    ");
      let done = false;
      o.body = o.body.replace(/(<picture>[\s\S]*?<\/picture>\s*)+/, () => { done = true; return blk + "\n    "; });
      if (done) { o.force = 1; bump("фото моделі: " + r.name); }
    });
  }
  // 2-й прохід: що змінити в кожному оффері
  const plan = offers.map((o) => {
    const cat = gcat[o.gid]; const D = cat && dict[cat]; if (!D) return null;
    const params = []; for (const m of o.body.matchAll(/<param name="([^"]+)"([^>]*)>([\s\S]*?)<\/param>/g)) params.push({ n: unx(m[1]), raw: m[0], v: unx(m[3]) });
    const P = {}; params.forEach((p) => (P[p.n] = p.v));
    const name = unx((o.body.match(/<name_ua>([\s\S]*?)<\/name_ua>/) || [])[1]) || unx((o.body.match(/<name>([\s\S]*?)<\/name>/) || [])[1]);
    const repl = []; const add = {}; const unit = {};
    for (const p of params) { const a = D[p.n]; if (!isSel(a)) continue; if ((a.v || {})[p.v] !== undefined) continue;
      const v = pick(a, p.v); if (v) repl.push({ raw: p.raw, n: p.n, v }); }
    const want = (n, cands) => { const a = D[n]; if (!isSel(a) || P[n] != null) return; for (const c of cands) { const v = pick(a, c); if (v) { add[n] = v; return; } } };
    const size = P["Розмір"] || ""; const sz = size.replace(/[–—]/g, "-");
    const hm = sz.match(/^(\d{2,3})(?:\s*-\s*(\d{2,3}))?\s*(?:см)?$/i);
    // Стать
    { const t = low(name + " " + (P["Стать"] || "")); const g = /дівч|девоч/.test(t), b = /хлопч|мальч/.test(t);
      const vend = unx((o.body.match(/<vendor>([\s\S]*?)<\/vendor>/) || [])[1]);
      // LETIMO без статі в назві й не рожевого кольору — Унісекс (14.12.2026, повнота карток)
      const uni = /уні|уни/.test(t) || (vend === "LETIMO" && g === b && !/рожев|пудр|фукс|малин/.test(t));
      want("Стать", g !== b ? [g ? "Для дівчаток" : "Для хлопчиків"] : (uni ? ["Унісекс"] : [])); }
    // Колір з відтінку, а якщо його немає — з назви (слово кольору після бренду), лише значенням довідника
    const SHADE = { "сіро-рожевий": "Сірий", "світлий беж": "Бежевий", "беж": "Бежевий", "темно-бежевий": "Бежевий", "молочний": "Молочний", "айворі": "Айворі", "пудра": "Пудра", "світла пудра": "Пудра", "шоколадний": "Шоколадний", "какао": "Коричневий", "графітовий": "Сірий", "світло-сірий": "Світло-сірий" };
    const nameCol = (() => { const m = name.match(/,\s*([а-яіїєґ'\- ]+?)\s*,\s*\d/i); const c = m ? low(m[1]) : ""; return c ? [SHADE[c], c.charAt(0).toUpperCase() + c.slice(1), /шокол|какао|кавов/.test(c) ? "Коричневий" : null] : []; })();
    want("Колір", [P["Відтінок"], ...nameCol]);
    // Сезон
    want("Сезон", [/зимов|зимн|утеплен|пухов|овчин|синтепон|ізософт|холлофайбер|термо/i.test(name) ? "Зима" : /демісез|демисез/i.test(name) ? "Демісезон" : /літн|летн|панам/i.test(name) ? "Літо" : null]);
    // Розміри
    if (hm && +hm[1] >= 44) {
      if (D["Розмір дитячих шапок"]) want("Розмір дитячих шапок", [sz, hm[1] + (hm[2] ? "-" + hm[2] : "") + " см."]);
      else want("Розмір дитячого одягу (за зростом)", [hm[1] + (hm[2] ? "-" + hm[2] : ""), hm[1]]);
    }
    // Вікова група (від зросту для одягу)
    if (hm && !D["Розмір дитячих шапок"]) { const h = +hm[1];
      const ag = h <= 56 ? ["З народження", "Від народження"] : h <= 62 ? ["Від 3-х місяців"] : h <= 68 ? ["Від 6-ти місяців"] : h <= 74 ? ["Від 9-ти місяців"]
        : h <= 80 ? ["Від 12-ти місяців", "Від 1 року"] : h <= 86 ? ["Від 18-ти місяців", "Від 1,5 років"] : h <= 92 ? ["Від 2 років"] : h <= 98 ? ["Від 3 років"]
        : h <= 104 ? ["Від 4 років"] : h <= 110 ? ["Від 5 років"] : h <= 116 ? ["Від 6 років"] : h <= 122 ? ["Від 7 років"] : h <= 128 ? ["Від 8 років"] : [];
      want("Вікова група", ag); }
    // Вид виробу — перше слово назви
    // 17.12.2026: назви тепер починаються з «Дитячий/Дитяча/Дитячі…» (builder/prom-titles.js) — вид виробу беремо після цього слова
    { const nm1 = name.replace(/^(?:Дитяч\S*|Детск\S*)\s+/i, "").replace(/^./, (c) => c.toUpperCase());
      const w = (nm1.match(/^[«"]?([А-ЯІЇЄҐа-яіїєґ'\-]+)/) || [])[1]; if (w) want("Вид виробу", [w, w.replace(/-.*/, "")]); }
    // 14.12.2026 етап 3: якщо перше слово не з довідника («Зимовий шолом…») — значення довідника, що стоїть у назві окремим словом
    // (перше за порядком). Те саме для «Тип тканини» — лише коли в назві рівно одне значення довідника.
    const inName = (n) => { const a = D[n]; if (!isSel(a)) return []; const nm = " " + low(name).replace(/[«»"(),.]/g, " ") + " ";
      return Object.keys(a.v || {}).filter((v) => v && v.length > 2).map((v) => ({ v, i: nm.search(new RegExp("[\\s-]" + low(v).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, Math.max(4, low(v).length - 2)) + "[а-яіїєґ']{0,3}[\\s-]")) })).filter((x) => x.i >= 0).sort((a1, b1) => a1.i - b1.i); };
    if (P["Вид виробу"] == null && !add["Вид виробу"]) { const c = inName("Вид виробу"); if (c.length) want("Вид виробу", [c[0].v]); }
    if (P["Тип тканини"] == null && !add["Тип тканини"]) { const c = inName("Тип тканини");
      // 15.12.2026: матеріал зазвичай у назві до першої коми («Шапка з флісом «Освін», джинсовий меланж…») — беремо перший
      // збіг до коми; після коми — колір/розмір (джинсовий меланж ≠ тканина «Джинс»).
      const cut = low(name).indexOf(",") >= 0 ? low(name).indexOf(",") + 1 : 1e9;
      const pre = c.filter((x) => x.i < cut); if (pre.length) want("Тип тканини", [pre[0].v]); }
    // Тип тканини
    want("Тип тканини", [P["Тип тканини"], /^(100%\s*бавовна|бавовна\s*100%)$/i.test(P["Склад"] || "") ? "Бавовна" : null]);
    // 14.12.2026 етап 2 (Дмитро: «заповни картки на 100%»): іграшки Kiddisvit — стать, вік, матеріал, живлення, персонажі
    // з картки kiddisvit.ua (_data/kd-chars.json), лише значеннями довідника категорії Prom.
    const k = KD[o.vc];
    if (k) {
      want("Стать", [{ "Обидві": "Унісекс", "Хлопчик": "Для хлопчиків", "Дівчинка": "Для дівчаток" }[String(k["Стать"] || "").trim()]]);
      // 15.12.2026 (перевірка карток: 268 «Без характеристик»): вік Kiddisvit буває «0 років - 1 рік», «1.5 років - 3 рокі», «Від 3 років» —
      // переводимо в місяці; де довідник категорії має лише загальні значення («Для дітей», «Дитяча») — беремо їх (іграшки Kiddisvit дитячі).
      const am = String(k["Вік"] || "").replace(/^\s*від\s*/i, "").match(/^\s*(\d+(?:[.,]\d+)?)\s*(рок|рік|міс)/i);
      if (am) { const n = parseFloat(am[1].replace(",", ".")); const mo = /міс/i.test(am[2]) ? Math.round(n) : Math.round(n * 12); const c = [];
        if (mo === 0) c.push("З народження", "Від народження");
        else if (mo % 12) c.push("Від " + mo + "-ти місяців", "Від " + mo + "-х місяців");
        if (mo === 18) c.push("Від 1,5 років");
        if (mo >= 12 && mo % 12 === 0) { const y = mo / 12; if (y === 1) c.push("Від 1 року", "Від 12-ти місяців"); else c.push("Від " + y + " років", "Від " + y + "-х років"); }
        c.push("Для дітей", "Дитяча");
        want("Вікова група", c); }
      const mt = low(k["Материал"] || "");
      const MAT = [[/^вініл$/, ["Вініл", "ПВХ"]], [/^(пвх|полівінілхлорид)$/, ["ПВХ", "Вініл"]], [/^пластик$|^пластмаса$/, ["Пластик", "Пластмаса"]], [/^полімерні матеріали$/, ["Полімер", "Пластик", "Пластмаса"]],
        [/^комбінован/, ["Комбінований"]], [/^метал,\s*пластик|^пластик,\s*метал/, ["Металопластик", "Комбінований"]], [/^метал$/, ["Метал"]], [/^дерево$/, ["Дерево"]],
        [/^текстиль$/, ["Текстиль"]], [/^плюш$/, ["Плюш"]], [/^силікон$/, ["Силікон"]], [/^гума$/, ["Гума"]], [/^картон$/, ["Картон"]], [/^папір$/, ["Папір"]]];
      for (const [re, c] of MAT) if (re.test(mt)) { want("Матеріал", c); break; }
      const pw = low(k["Живлення"] || ""); if (/^акум/.test(pw)) want("Тип живлення", ["Акумулятор"]); else if (/^батар/.test(pw)) want("Тип живлення", ["Батарейки"]);
      const vend0 = unx((o.body.match(/<vendor>([\s\S]*?)<\/vendor>/) || [])[1]);
      want("Персонажі", [k["Серія"], vend0]);
      // габарити (мм, як у довіднику Prom): іграшка — «Габарити іграшки, см (Ш х Д х В)», упаковка — «Габарити упаковки…»
      const dims = (str, names) => { const m = String(str || "").replace(/,/g, ".").match(/^\s*([\d.]+)\s*[xх×]\s*([\d.]+)\s*[xх×]\s*([\d.]+)/i); if (!m) return;
        names.forEach((n, j) => { const a = D[n]; const v = Math.round(+m[j + 1] * 10); if (a && a.t === "real" && P[n] == null && v > 0 && v <= 1000) { add[n] = String(v); unit[n] = "мм"; } }); };
      dims(k["Габарити іграшки, см (Ш х Д х В)"], ["Ширина", "Довжина", "Висота"]);
      dims(k["Габарити упаковки, см (Ш х Д х В)"], ["Ширина упакування", "Довжина упаковки", "Висота упаковки"]);
      if (String(k["Звук (укр.)"] || "").trim() === "є") want("Особливості", ["Звукові ефекти"]);
    }
    const country = !/<country>/.test(o.body) && P["Країна виробник"] ? P["Країна виробник"] : null;
    return { repl, add, country, P, name, unit };
  });
  // 14.12.2026 ТЕСТ (Дмитро: «так»): у шапках розмір — характеристика різновидів, тому замість додавання
  // перейменовуємо «Розмір» → «Розмір дитячих шапок» (значення з довідника). Кількість характеристик різновидів не змінюється.
  // Поки лише для тестових груп; після перевірки на Prom — для всіх.
  // 14.12.2026: тест на TALVI-03333 пройшов (різновиди цілі, розмір у фільтрі) — для ВСІХ шапок; для одягу — поки тестова група.
  const CLOTH_TEST_GROUPS = new Set(["3713451"]);
  // 14.12.2026 (Дмитро обрав «фід під кабінет»): 9 груп Talvi, які Prom не дає перебудувати імпортом — у кабінеті різновиди
  // на «Відтінок + Цвет» / старий «Размер». Для них фід повторює структуру кабінету: без перейменування розміру,
  // без прибирання/заміни «Колір»; «Колір» — точно як у кабінеті (_data/prom-locked-groups.json).
  let LOCK = {}; try { LOCK = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "prom-locked-groups.json"), "utf8")).groups || {}; } catch (e) {}
  const lockBySku = {}; for (const [b, gr] of Object.entries(LOCK)) for (const [vc, it] of Object.entries(gr.items || {})) lockBySku[vc] = { b, it, axes: gr["осі_кабінету"] || [] };
  const lockedG = new Set(); offers.forEach((o) => { if (lockBySku[o.vc]) lockedG.add(o.gid); });
  const groupsAll = {}; offers.forEach((o, i) => (groupsAll[o.gid] = groupsAll[o.gid] || []).push(i));
  for (const [g, ids] of Object.entries(groupsAll)) {
    const D = dict[gcat[g]]; if (!D || lockedG.has(g)) continue;
    const target = D["Розмір дитячих шапок"] ? "Розмір дитячих шапок" : (D["Розмір дитячого одягу (за зростом)"] ? "Розмір дитячого одягу (за зростом)" : null);
    if (!target) continue;
    const A = D[target];
    if (ids.some((i) => !plan[i] || plan[i].P["Розмір"] == null || plan[i].P[target] != null)) continue;
    const vals = ids.map((i) => pick(A, plan[i].P["Розмір"]));
    if (vals.some((v) => !v)) { bump("перейменування розміру: не всі значення в довіднику"); continue; }
    if (new Set(vals).size !== new Set(ids.map((i) => plan[i].P["Розмір"])).size) { bump("перейменування розміру: злипаються різні розміри"); continue; }
    ids.forEach((i, k) => { offers[i].sizeRename = { n: target, v: vals[k] }; delete plan[i].add[target]; offers[i].force = 1; bump("перейменовано Розмір → " + target); });
  }
  // 14.12.2026 етап 2 (повнота): стать і вікова група — властивість ТОВАРУ, а не різновиду. Одне значення на всю групу,
  // інакше Prom робить з них додатковий селектор (перекреслені варіанти) або правило груп їх відкидає.
  //  • Стать: з назв усіх різновидів (дівч/хлопч; обидві в одній групі → Унісекс); якщо в назвах немає — з опису
  //    (unisex/унісекс або обидві статі → Унісекс; лише одна → вона). Немає даних — не пишемо.
  //  • Вікова група (одяг за зростом): наймолодша в групі — «від N» правдиве для всієї групи.
  const descOf = (i) => low(unx((offers[i].body.match(/<description_ua>([\s\S]*?)<\/description_ua>/) || [])[1]).replace(/<[^>]+>/g, " ")).slice(0, 4000);
  for (const [g, ids] of Object.entries(groupsAll)) {
    const D = dict[gcat[g]]; if (!D || ids.some((i) => !plan[i])) continue;
    const aS = D["Стать"];
    if (isSel(aS)) {
      const have = new Set(ids.map((i) => plan[i].P["Стать"]).filter(Boolean).map((v) => pick(aS, v) || v));
      let val = null;
      if (have.size === 1) val = [...have][0];
      else if (have.size === 0) {
        const nms = ids.map((i) => low(plan[i].name)); const G_ = (s) => /дівч|девоч/.test(s), B_ = (s) => /хлопч|мальч/.test(s);
        const allG = nms.every((s) => G_(s) && !B_(s)), allB = nms.every((s) => B_(s) && !G_(s)), anyG = nms.some(G_), anyB = nms.some(B_);
        const fromDesc = () => { const ds = ids.slice(0, 3).map(descOf).join(" | "); const dg = /дівч/.test(ds), db = /хлопч/.test(ds);
          return /унісекс|unisex|uni sex/.test(ds) || (dg && db) ? "Унісекс" : dg ? "Для дівчаток" : db ? "Для хлопчиків" : null; };
        if (allG) val = "Для дівчаток"; else if (allB) val = "Для хлопчиків"; else if (anyG && anyB) val = "Унісекс";
        else if (nms.some((s) => /уні|уни/.test(s))) val = "Унісекс";
        else if (anyG || anyB) val = fromDesc() || "Унісекс"; // частина різновидів «для дівчинки», решта без статі
        else val = fromDesc();
      }
      const v = val && pick(aS, val);
      if (v) ids.forEach((i) => { if (plan[i].P["Стать"] == null) { plan[i].add["Стать"] = v; bump("стать групи: " + v); } });
    }
    const aA = D["Вікова група"];
    if (isSel(aA) && ids.length > 1 && ids.every((i) => plan[i].P["Вікова група"] == null)) {
      const hs = ids.map((i) => { const P = plan[i].P; const s = String(P["Розмір дитячого одягу (за зростом)"] || P["Розмір"] || "").replace(/[–—]/g, "-"); const m = s.match(/^(\d{2,3})(?:\s*-\s*\d{2,3})?\s*(?:см)?/); return m && +m[1] >= 44 ? +m[1] : null; });
      if (hs.every((h) => h)) { const h = Math.min(...hs);
        const ag = h <= 56 ? ["З народження", "Від народження"] : h <= 62 ? ["Від 3-х місяців"] : h <= 68 ? ["Від 6-ти місяців"] : h <= 74 ? ["Від 9-ти місяців"]
          : h <= 80 ? ["Від 12-ти місяців", "Від 1 року"] : h <= 86 ? ["Від 18-ти місяців", "Від 1,5 років"] : h <= 92 ? ["Від 2 років"] : h <= 98 ? ["Від 3 років"]
          : h <= 104 ? ["Від 4 років"] : h <= 110 ? ["Від 5 років"] : h <= 116 ? ["Від 6 років"] : h <= 122 ? ["Від 7 років"] : h <= 128 ? ["Від 8 років"] : [];
        let v = null; for (const c of ag) { v = pick(aA, c); if (v) break; }
        if (v) ids.forEach((i) => { plan[i].add["Вікова група"] = v; bump("вік групи: " + v); }); }
    }
  }
  // правило груп: додаємо назву лише якщо її отримують усі офери групи
  const byG = {}; offers.forEach((o, i) => (byG[o.gid] = byG[o.gid] || []).push(i));
  // 14.12.2026: група, де частина різновидів має «Колір»/«Відтінок», а частина ні (напр. бежевий + шоколадний LETIMO),
  // Prom відкидає («знайдені характеристики, яких немає в основного товару — Відтінок, Цвет»). Колір решті беремо з назви,
  // лише значенням із довідника категорії; «Відтінок» — те саме слово з назви.
  const exempt = {};
  for (const [g, ids] of Object.entries(byG)) {
    if (ids.length < 2) continue;
    const has = ids.filter((i) => plan[i] && plan[i].P["Колір"] != null), miss = ids.filter((i) => plan[i] && plan[i].P["Колір"] == null);
    if (!has.length || !miss.length) continue;
    const D = dict[gcat[g]]; const A = D && D["Колір"]; if (!A) continue;
    const res = miss.map((i) => { const nm = low(plan[i].name); const words = nm.split(/[^а-яіїєґa-z'\-]+/).filter(Boolean);
      const hit = plan[i].add["Колір"] || Object.keys(A.v).find((v) => v && words.includes(low(v))); return hit || null; });
    if (res.some((r) => !r)) { bump("колір групи не визначено з назви"); continue; }
    miss.forEach((i, k) => { plan[i].add["Колір"] = res[k]; if (has.some((h) => plan[h].P["Відтінок"] != null) && plan[i].P["Відтінок"] == null) plan[i].add["Відтінок"] = res[k]; bump("колір групи з назви"); });
    exempt[g] = new Set(["Колір", "Відтінок"]);
  }
  for (const ids of Object.values(byG)) {
    const names = new Set(); ids.forEach((i) => plan[i] && Object.keys(plan[i].add).forEach((n) => names.add(n)));
    const val = (i, n) => (plan[i] ? (plan[i].add[n] != null ? plan[i].add[n] : plan[i].P[n]) : undefined);
    for (const n of names) {
      if (exempt[Object.keys(byG).find((g) => byG[g] === ids)] && exempt[Object.keys(byG).find((g) => byG[g] === ids)].has(n)) continue;
      const all = ids.every((i) => plan[i] && val(i, n) != null);
      // 14.12.2026: Prom дозволяє різновидам відрізнятися не більше ніж 3 характеристиками («перевищений ліміт унікальних
      // характеристик(3)»). Тому в групу з кількох офферів додаємо лише характеристику з ОДНАКОВИМ значенням для всіх.
      const same = all && new Set(ids.map((i) => val(i, n))).size === 1;
      let okVary = false;
      if (all && !same && n === "Колір") { const vary = new Set(); const names2 = new Set(); ids.forEach((i) => Object.keys(plan[i].P).forEach((k) => names2.add(k)));
        names2.forEach((k) => { if (new Set(ids.map((i) => plan[i].P[k])).size > 1) vary.add(k); }); okVary = vary.size + 1 <= 3; }
      if (!all || (ids.length > 1 && !same && !okVary)) ids.forEach((i) => { if (plan[i] && plan[i].add[n]) { delete plan[i].add[n]; bump("відкладено (різновиди): " + n); } });
    }
    // виправлення значень не має збільшувати кількість різних характеристик у групі
    if (ids.length > 1) { const rn = new Set(); ids.forEach((i) => plan[i] && plan[i].repl.forEach((r) => rn.add(r.n)));
      for (const n of rn) {
        const before = new Set(ids.map((i) => (plan[i] ? plan[i].P[n] : undefined)));
        const after = new Set(ids.map((i) => { const p = plan[i]; if (!p) return undefined; const r = p.repl.find((z) => z.n === n); return r ? r.v : p.P[n]; }));
        if (after.size > before.size) ids.forEach((i) => { if (plan[i]) { const k = plan[i].repl.findIndex((z) => z.n === n); if (k >= 0) { plan[i].repl.splice(k, 1); bump("відкладено виправлення (різновиди): " + n); } } });
      } }
  }
  // збірка результату
  let out = ""; let last = 0; let changed = 0;
  offers.forEach((o, i) => {
    const p = plan[i]; out += x.slice(last, o.start); last = o.start + o.len;
    if (!o.force && (!p || (!p.repl.length && !Object.keys(p.add).length && !p.country && !/<name(?:_ua)?>(?:<!\[CDATA\[)?[^<]{131,}/.test(o.body)))) { out += x.slice(o.start, o.start + o.len); return; }
    let b = o.body;
    if (o.sizeRename) b = b.replace(/<param name="Розмір"[^>]*>[\s\S]*?<\/param>/, `<param name="${esc(o.sizeRename.n)}">${esc(o.sizeRename.v)}</param>`);
    if (!p) { out += `<offer${o.attrs}>${b}</offer>`; return; }
    // 14.12.2026: Prom обрізає назву понад 130 символів посеред слова — скорочуємо охайно (спершу прибираємо склад у кінці)
    b = b.replace(/<(name_ua|name)>(<!\[CDATA\[)?([\s\S]*?)(\]\]>)?<\/\1>/g, (w, t, c1, v, c2) => { let s = v.trim(); if (s.length <= 130) return w;
      s = s.replace(/,\s*\d+%\s*[^,]*$/, ""); while (s.length > 130 && s.includes(",")) s = s.slice(0, s.lastIndexOf(",")); if (s.length > 130) s = s.slice(0, 130).replace(/\s+\S*$/, "");
      bump("скорочено назву (>130)"); return "<" + t + ">" + (c1 || "") + s + (c2 || "") + "</" + t + ">"; });
    for (const r of p.repl) { b = b.replace(r.raw, `<param name="${esc(r.n)}">${esc(r.v)}</param>`); bump("виправлено: " + r.n); }
    const ins = Object.entries(p.add).map(([n, v]) => { bump("додано: " + n); return `<param name="${esc(n)}"${p.unit && p.unit[n] ? ` unit="${esc(p.unit[n])}"` : ""}>${esc(v)}</param>`; });
    if (p.country) { ins.push(`<country>${esc(p.country)}</country>`); bump("додано: <country>"); }
    if (ins.length) b = b.replace(/\s*$/, "\n" + ins.join("\n") + "\n");
    changed++; out += `<offer${o.attrs}>${b}</offer>`;
  });
  out += x.slice(last);
  // переміщені різновиди ставимо одразу після основного товару групи (Prom вважає основним перший у файлі)
  for (const o of offers.filter((z) => z.after)) {
    const m = out.match(new RegExp('<offer\\b[^>]*>(?:(?!</offer>)[\\s\\S])*?<vendorCode>(?:<!\\[CDATA\\[)?\\s*' + o.vc.replace(/[-]/g, "\\-") + '\\s*(?:\\]\\]>)?</vendorCode>[\\s\\S]*?</offer>'));
    const t = out.match(new RegExp('<offer\\b[^>]*>(?:(?!</offer>)[\\s\\S])*?<vendorCode>(?:<!\\[CDATA\\[)?\\s*' + o.after.replace(/[-]/g, "\\-") + '\\s*(?:\\]\\]>)?</vendorCode>[\\s\\S]*?</offer>'));
    if (!m || !t) continue;
    out = out.replace(m[0], ""); out = out.replace(t[0], t[0] + "\n" + m[0]); bump("ДоРечі: переставлено після основного");
  }
  // 14.12.2026 (Дмитро: «на талві 17 кольорів доступно, а у мене ніхера»): якщо в групі різняться і «Відтінок», і «Колір»,
  // Prom показує ДВА селектори кольору — комбінації не збігаються, і майже всі варіанти виглядають перекресленими.
  // Лишаємо один селектор — «Відтінок» (точна назва кольору постачальника), «Колір» з усіх різновидів такої групи прибираємо.
  { const re = /<offer\b[^>]*\bgroup_id="(\d+)"[^>]*>[\s\S]*?<\/offer>/g; const sh = {}, co = {}; let mm;
    const pv = (b, n) => { const r = b.match(new RegExp('<param name="' + n + '"[^>]*>([\\s\\S]*?)</param>')); return r ? r[1].trim() : ""; };
    while ((mm = re.exec(out))) { const g = mm[1]; (sh[g] = sh[g] || new Set()).add(pv(mm[0], "Відтінок")); (co[g] = co[g] || new Set()).add(pv(mm[0], "Колір")); }
    const bad = new Set(Object.keys(sh).filter((g) => sh[g].size > 1 && co[g].size > 1 && !lockedG.has(g)));
    out = out.replace(re, (w, g) => { if (!bad.has(g)) return w; bump("прибрано другий селектор Колір (групи з Відтінком)"); return w.replace(/\s*<param name="Колір"[^>]*>[\s\S]*?<\/param>/g, ""); });
    console.log("PCE груп із подвійним кольором виправлено: " + bad.size); }
  // 14.12.2026 етап 2: «Колір» у фільтр Prom без другого селектора. «Колір» у Prom — одне значення з довідника (21–28 базових
  // кольорів), «Відтінок» — точна назва постачальника. Відтінок зводимо до базового кольору (лише однозначні відповідності):
  //  • усі відтінки групи → різні базові кольори: селектор робимо «Колір» (довідник, у фільтр), «Відтінок» прибираємо;
  //  • усі відтінки групи → один базовий колір: «Колір» однаковий для всієї групи (не селектор), «Відтінок» лишається;
  //  • інакше (кілька відтінків злипаються в один колір або є принт) — лише «Відтінок», без «Колір» (як зараз).
  { const FAM = [[/^(молочн|айвор|слонов)/, ["Молочний", "Білий"]], [/^біл/, ["Білий"]], [/^(вершков|кремов|крем$)/, ["Молочний", "Бежевий"]],
      [/^(світл\S* ?беж|темн\S* ?беж|беж|пісочн|капучин)/, ["Бежевий"]], [/^(коричн|шоколад|мокко|кав|какао|умбр|горіх)/, ["Коричневий"]],
      [/^(сір|світло-сір|темно-сір|графіт|світло-графіт|антрацит)/, ["Сірий"]], [/^(пудр|світл\S* пудр|темн\S* пудр|персиков\S* пудр)/, ["Пудровий", "Рожевий"]],
      [/^(рожев|світло-рожев|світл\S* рожев|яскрав\S* рожев|пильн\S* троянд)/, ["Рожевий"]], [/^малин/, ["Малиновий", "Рожевий"]], [/^фукс/, ["Фуксія"]],
      [/^(цеглян|теракот)/, ["Теракотовий"]], [/^червон/, ["Червоний"]], [/^(бордо|бордов|вишнев|марсал)/, ["Бордовий"]],
      [/^(темно-син|син|морськ|сапфір|джинс|світл\S* джинс|індиго|електрик)/, ["Синій"]], [/^(блакит|світло-блакит|небесн)/, ["Блакитний"]],
      [/^(хакі|світл\S* хакі|олив)/, ["Хакі"]], [/^(фісташк|салатов)/, ["Салатовий"]], [/^(зелен|темно-зелен|смарагд|лавров|пляшков)/, ["Зелений"]],
      [/^(гірчиц|гірчичн|темн\S* гірчиц)/, ["Гірчичний", "Жовтий"]], [/^(жовт|світл\S* жовт|лимонн)/, ["Жовтий"]], [/^(помаранч|оранж)/, ["Помаранчевий"]],
      [/^(лаванд|бузок|бузков)/, ["Бузковий", "Фіолетовий"]], [/^фіолет/, ["Фіолетовий"]], [/^чорн/, ["Чорний"]], [/^бірюз/, ["Бірюзовий"]], [/^золот/, ["Золотистий"]]];
    const base = (shade, cv) => { const s = low(shade).replace(/^[a-z]?-?\d+\s+/i, "").replace(/^-?\d+\s+/, "").trim(); if (!s || /,|\/| і | з |принт|квіт|зірк|смуж|клітин|горош|ведмед|сердеч|різнокол/.test(s)) return null;
      const ex = cv.find((v) => low(v) === s); if (ex) return ex;
      for (const [re, c] of FAM) if (re.test(s)) { for (const x of c) if (cv.includes(x)) return x; return null; } return null; };
    // 17.12.2026 (Дмитро: «разом все»): розширені відповідники відтінків → колір довідника: коди-префікси «(1044) Коричневий», «KZ050 Сірий»,
    // «меланж», сизий/попелястий → Сірий, світла оливка, ніжно-/темно-рожевий, ліловий, м'ята/корал (лише значення, що є в довіднику категорії).
    // ЛИШЕ для НОВИХ груп (жодного офферу немає в кабінеті, _data/prom-cats.json): у наявних групах кабінету вісь — «Відтінок»
    // (перевірено: 4 пробні групи), і Prom не дає перебудувати вісь імпортом на «Колір» («різновиди у файлі та кабінеті побудовані на різних характеристиках»).
    let CAB = new Set(); try { for (const r of JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "prom-cats.json"), "utf8")).rows || []) CAB.add(String(r[1])); } catch (e) {}
    const FAMX = [[/^((світл\S*|ніжн\S*|темн\S*)[- ]?)?(молочн|айвор|слонов)/, ["Молочний", "Білий"]], [/^капучі/, ["Капучино", "Бежевий"]],
      [/^(сизий|попелят)/, ["Сірий"]], [/^(ніжно-рожев|темно-рожев|темн\S* рожев)/, ["Рожевий"]], [/^((світл\S*|темн\S*|пастельн\S*) )?олив/, ["Оливковий", "Хакі"]],
      [/^((світл\S*|темн\S*|яскрав\S*)[- ]?)?лілов/, ["Ліловий", "Бузковий", "Фіолетовий"]], [/^аметист/, ["Фіолетовий"]], [/^світл\S* (бузок|бузков|лаванд)/, ["Бузковий", "Фіолетовий"]],
      [/^(світло-|темна? )?(м'ят|ментол)/, ["Ментоловий", "М'ятний"]], [/^корал/, ["Кораловий"]]];
    const baseX = (shade, cv) => { const s = low(shade).replace(/^\(\s*[a-z0-9]+\s*\)\s*/i, "").replace(/^[a-z]{1,4}\d+\s+/i, "").replace(/ меланж$/, "").trim();
      for (const [re, c] of FAMX) if (re.test(s)) { for (const x of c) if (cv.includes(x)) return x; return null; }
      return base(s, cv); };
    const re = /<offer\b([^>]*)>([\s\S]*?)<\/offer>/g; const grp = {}; let mm;
    const pv = (b, n) => { const r = b.match(new RegExp('<param name="' + n + '"[^>]*>([\\s\\S]*?)</param>')); return r ? unx(r[1]) : null; };
    while ((mm = re.exec(out))) { const at = mm[1], b = mm[2]; const g = (at.match(/group_id="([^"]+)"/) || [])[1] || "s" + (at.match(/\bid="([^"]+)"/) || [])[1]; (grp[g] = grp[g] || []).push({ id: (at.match(/\bid="([^"]+)"/) || [])[1], sh: pv(b, "Відтінок"), co: pv(b, "Колір") }); }
    const dec = {}; let nSw = 0, nSame = 0, nNo = 0;
    for (const [g, L] of Object.entries(grp)) {
      const D = dict[gcat[g]]; const cv = D && D["Колір"] ? Object.keys(D["Колір"].v || {}).filter(Boolean) : []; if (!cv.length) continue;
      if (lockedG.has(g) || L.some((x) => !x.sh) || L.some((x) => x.co)) continue; // або без відтінку, або колір уже є — не чіпаємо
      let m = L.map((x) => base(x.sh, cv)); if (m.some((x) => !x) && CAB.size > 1000 && L.every((x) => !CAB.has(String(x.id)))) m = L.map((x) => baseX(x.sh, cv)); if (m.some((x) => !x)) { nNo++; continue; }
      const shades = new Set(L.map((x) => x.sh)), cols = new Set(m);
      if (cols.size === 1) { dec[g] = { mode: "same", map: Object.fromEntries(L.map((x, i) => [x.sh, m[i]])) }; nSame++; }
      else if (cols.size === shades.size) { dec[g] = { mode: "switch", map: Object.fromEntries(L.map((x, i) => [x.sh, m[i]])) }; nSw++; }
      else nNo++;
    }
    out = out.replace(re, (w, at, b) => { const g = (at.match(/group_id="([^"]+)"/) || [])[1] || "s" + (at.match(/\bid="([^"]+)"/) || [])[1]; const d = dec[g]; if (!d) return w;
      const sh = pv(b, "Відтінок"); const c = d.map[sh]; if (!c) return w; let nb = b;
      if (d.mode === "switch") nb = nb.replace(/<param name="Відтінок"[^>]*>[\s\S]*?<\/param>/, '<param name="Колір">' + esc(c) + "</param>");
      else nb = nb.replace(/\s*$/, '\n<param name="Колір">' + esc(c) + "</param>\n");
      bump(d.mode === "switch" ? "колір: селектор Відтінок → Колір" : "колір: один на групу"); return "<offer" + at + ">" + nb + "</offer>"; });
    console.log("PCE колір: груп із селектором «Колір» " + nSw + ", з одним кольором " + nSame + ", без однозначного кольору " + nNo); }
  // 14.12.2026 (Дмитро: «звіт не повинен давати жодної помилки»; «заповни картки на 100%»). Помилки звіту імпорту Prom і країна:
  //  • «Невідомий виробник» (251) — бренду немає в довіднику Prom (атрибут 18). Де справжній виробник є в довіднику і це
  //    підтверджено (код товару Kiddisvit / Дмитро) — ставимо його; де немає — <vendor> не передаємо, бренд іде характеристикою «Бренд».
  //  • «Ви не можете вказати знижку…» (275) — oldprice у товарів «немає в наявності»: Prom знижку їм не приймає.
  //  • «Поле vendorCode: максимальна довжина 25» (2) — для Prom скорочуємо (без дефісів).
  //  • Країна (<country>): Talvi і Timi Tex — українські виробники (з опису бренду); іграшки — «Країна походження» з картки Kiddisvit.
  { let kd = {}; try { kd = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "kd-chars.json"), "utf8")).m || {}; } catch (e) {}
    const VMAP = { "Timi Tex": "Timi", "Battat Lite": "Battat", "Miniverse": "MGA's Miniverse", "Bunch O Bubbles": "Zuru", "Bitzee": "Spin Master", "Curlimals": "Golden Bear" };
    const VUNK = new Set(["Midirik", "ChikiBoom", "Jelly Blox", "Nanomals", "MIGHTY JAXX", "Mini House", "Slime Mart", "REAL FX", "Mirror Mi", "QT Bunnies", "QT Puppies",
      "4SF Manga Dolls", "Bloopies", "Peekapets", "STITCH", "Pixel Petz", "Stretch Armstrong", "Dream Seekers", "Super Mario", "Lummiville"]);
    const CB = { "Talvi": "Україна", "Timi Tex": "Україна", "LETIMO": "Україна", "ЛІО": "Україна", "Findik": "Туреччина", "Midirik": "Туреччина" }; // LETIMO, ЛІО — Україна; Findik, Midirik — Туреччина (Дмитро, 15.12.2026)
    const CK = { "КНР": "Китай", "В'єтнам": "В'єтнам", "Індонезія": "Індонезія", "ІТАЛІЯ": "Італія", "ЯПОНІЯ": "Японія", "Тайвань": "Тайвань", "Таїланд": "Таїланд", "Швеція": "Швеція", "Бангладеш": "Бангладеш" };
    out = out.replace(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, (w, at, b) => {
      let nb = b;
      const vend = unx((b.match(/<vendor>([\s\S]*?)<\/vendor>/) || [])[1]);
      const vc = unx((b.match(/<vendorCode>([\s\S]*?)<\/vendorCode>/) || [])[1]);
      if (!/<country>/.test(nb)) { const brand0 = unx((b.match(/<param name="Бренд">([\s\S]*?)<\/param>/) || [])[1]); const c = CB[vend] || CB[brand0] || (kd[vc] ? CK[String(kd[vc]["Страна происхождения"] || "").trim()] : null);
        if (c) { nb = nb.replace(/\s*$/, "\n<country>" + esc(c) + "</country>\n"); bump("країна: " + c); } }
      if (lockBySku[vc]) { const L0 = lockBySku[vc], it = L0.it, ax = L0.axes;
        const put = (n, v) => { nb = nb.replace(new RegExp('\\s*<param name="' + n + '"[^>]*>[\\s\\S]*?<\\/param>', "g"), ""); if (v) nb = nb.replace(/\s*$/, "\n<param name=\"" + n + "\">" + esc(v) + "</param>\n"); };
        put("Колір", it["Колір"]);
        if (ax.includes("Відтінок")) put("Відтінок", it["Відтінок"]);
        if (ax.includes("Розмір")) { put("Розмір дитячих шапок", null); put("Розмір", it["Розмір"]); } // старий кастомний «Размер», як у кабінеті
        else if (L0.b === "TALVI-04966-102143") { put("Розмір дитячих шапок", null); put("Розмір", null); } // у кабінеті «Розе» розмір не є віссю
        bump("група під структуру кабінету"); }
      if (VMAP[vend]) { nb = nb.replace(/<vendor>[\s\S]*?<\/vendor>/, "<vendor>" + esc(VMAP[vend]) + "</vendor>"); bump("виробник з довідника Prom: " + vend + " → " + VMAP[vend]); }
      else if (VUNK.has(vend)) { nb = nb.replace(/\s*<vendor>[\s\S]*?<\/vendor>/, ""); if (!/<param name="Бренд"/.test(nb)) nb = nb.replace(/\s*$/, "\n<param name=\"Бренд\">" + esc(vend) + "</param>\n"); bump("немає в довіднику Prom → «Бренд»: " + vend); }
      if (/available="false"/.test(at) && /<oldprice>/.test(nb)) { nb = nb.replace(/\s*<oldprice>[\s\S]*?<\/oldprice>/g, ""); bump("прибрано oldprice у відсутніх"); }
      // 14.12.2026: «Для N товарів автоматично визначена категорія» (звіт імпорту, Prom рахує як «невірні дані») — у товару
      // немає <portal_category_id> або він не той, що в кабінеті. Ставимо категорію групи з кабінету (_data/prom-dict.json → map).
      { const g = (at.match(/group_id="([^"]+)"/) || [])[1] || "s" + (at.match(/\bid="([^"]+)"/) || [])[1]; const vcM = unx((nb.match(/<vendorCode>([\s\S]*?)<\/vendorCode>/) || [])[1]); const cc = (ADULT_CATS[g] && String(ADULT_CATS[g])) || ccat[g] || (map[vcM] ? String(map[vcM]) : null); // 17.12.2026: після «ДоРечі: окрема позиція» група змінилась — категорію беремо і за артикулом
        // 24.12.2026 (Дмитро): категорію визначає сам Prom — у фід іде поточна з кабінету, нові товари без категорії; виправляємо лише явні дурниці (builder/prom-cat-guard.js)
        let want = cc; try { const nmU = unx((nb.match(/<name_ua>([\s\S]*?)<\/name_ua>/) || [])[1]) || unx((nb.match(/<name>([\s\S]*?)<\/name>/) || [])[1]); want = require("./prom-cat-guard").forFeed((at.match(/\bid="([^"]+)"/) || [])[1], nmU); } catch (e) { console.log("prom-cat-guard: " + e.message); }
        const cur = (nb.match(/<portal_category_id>(\d+)<\/portal_category_id>/) || [])[1];
        if (want === "") { if (cur) { nb = nb.replace(/\s*<portal_category_id>\d+<\/portal_category_id>/g, ""); bump("новий товар: категорію визначить Prom"); } }
        else if (want && !cur) { nb = nb.replace(/\s*$/, "\n<portal_category_id>" + want + "</portal_category_id>\n"); bump("додано portal_category_id з кабінету"); }
        else if (want && cur !== want) { nb = nb.replace(/<portal_category_id>\d+<\/portal_category_id>/, "<portal_category_id>" + want + "</portal_category_id>"); bump("portal_category_id як у кабінеті"); } }
      nb = nb.replace(/<vendorCode>([\s\S]*?)<\/vendorCode>/, (m0, v) => { const s = unx(v); if (s.length <= 25) return m0; bump("артикул скорочено для Prom (>25)"); return "<vendorCode>" + esc(s.replace(/-/g, "").slice(0, 25)) + "</vendorCode>"; });
      // 15.12.2026 (Дмитро: «хіба всі в наявності?»): товари «(під замовлення)» (ДоРечі шиє ~5–15 роб. днів) не можна позначати
      // «Готово до відправки» (in_stock="true" = товар точно є і готовий до відправки; Prom рахує по них показник успішних замовлень).
      // Лишаємо «В наявності» (available="true") з позначкою в назві й строком в описі.
      let at2 = at; const nmU = unx((nb.match(/<name_ua>([\s\S]*?)<\/name_ua>/) || [])[1]) || unx((nb.match(/<name>([\s\S]*?)<\/name>/) || [])[1]);
      if (/під замовлення|под заказ/i.test(nmU) && /\sin_stock="true"/.test(at2)) { at2 = at2.replace(/\sin_stock="true"/, ' in_stock="false"'); bump("під замовлення: без «Готово до відправки»"); }
      return nb === b && at2 === at ? w : "<offer" + at2 + ">" + nb + "</offer>";
    });
  }
  // 14.12.2026: основний товар групи в кабінеті Prom = товар із map (список товарів кабінету містить лише основні). Prom вважає
  // основним перший у файлі, тож ставимо основний товар кабінету першим у своїй групі (лише коли такий у групі рівно один).
  { const re = /<offer\b[^>]*\bgroup_id="([^"]+)"[^>]*>[\s\S]*?<\/offer>/g; const G = {}; let mm;
    while ((mm = re.exec(out))) (G[mm[1]] = G[mm[1]] || []).push(mm[0]);
    let moved = 0;
    for (const L of Object.values(G)) { if (L.length < 2) continue;
      const vc = (w) => unx((w.match(/<vendorCode>([\s\S]*?)<\/vendorCode>/) || [])[1]);
      const base = L.filter((w) => map[vc(w)] != null); if (base.length !== 1 || base[0] === L[0]) continue;
      out = out.replace(base[0], ""); out = out.replace(L[0], base[0] + "\n" + L[0]); moved++; }
    bump("основний товар кабінету першим у групі", moved); }
  try { out = require("./prom-size-range").fix(out); } catch (e) { console.log("prom-size-range: " + e.message); } // 30.12.2026: усі розміри групи в назві
  console.log("PCE офферів змінено: " + changed + " з " + offers.length + " | " + JSON.stringify(stat));
  if (!DRY) fs.writeFileSync(GZ, zlib.gzipSync(Buffer.from(out, "utf8"), { level: 9 }));
}
main();
