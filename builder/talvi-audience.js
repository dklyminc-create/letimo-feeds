'use strict';
// 22.12.2026 (Дмитро): шапки, шарфи, вушанки Talvi часто підходять і дітям, і дорослим (так пише сам Talvi в описі), а слово
// «Дитячий/Дитяча» в назві відлякує дорослих покупців — продажі впали. Для кого модель, вирішує ОПИС Talvi, а не ми:
//   kid   — лише діти                 → «Дитяча …» лишається;
//   both  — діти й дорослі / підлітки → назва без «Дитяча», «для дівчинки/хлопчика»;
//   adult — підлітки й дорослі        → так само без дитячих слів.
// Головне джерело — поля «Вік» і «Стать» та опис на talvi-ukraine.com (_data/talvi-age.json, builder/talvi-age.js). Моделі ще немає в базі → опис нашої картки.
// Опис мовчить → за розміром: від 54 см — доросла голова (слова Дмитра), «48–58», «універсальний» — і дітям, і дорослим.
const strip = (s) => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&(?:#0?39|apos);/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
// Наші службові тексти (мірка, оплата програмами) і характеристики — не слова Talvi про аудиторію
const NOISE = /Пакунок малюка|Турбота про дитину|Оплата на рахунок|Виміряйте|Измерьте|Сумніваєтеся|штучного інтелекту|искусственного интеллекта|Сомневаетесь|від українського бренду|от украинского бренда|^\s*(?:Бренд|Склад|Розміри?|Кольори|Колір|Стать|Состав|Размеры?|Цвета?|Пол)(?![а-яіїєґ])[^:]{0,25}:/i;
function facts(desc) {
  return strip(desc).split(/<\/?(?:li|p|br|ul|h\d|div)\b[^>]*>|\n/i).map((x) => x.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
    .filter((x) => x && !NOISE.test(x)).join(' // ');
}
const ADULT = /доросл|дорсл|жінк|жінок|жіноч|чоловік(?!ч)|чоловіч(?!ок)|(?:на|та|і|й|для)\s+мам|взросл|женщин|женск|мужчин|мужск|матус/i;
const TEEN = /підліт|подрост/i;
const KID = /дітей|дітям|діток|діткам|дітк|дитин|дитяч|малюк|малеч|малят|немовл|новонар|дівчат|дівчин|хлопч|рочк|голівк|детей|детям|деток|ребен|детск|малыш|девоч|мальч/i;
function sizeRange(s) {
  const m = String(s || '').match(/(?:^|\D)([3-6]\d)\s*[-–\/]\s*([3-6]\d)(?!\d)/); if (m) return [+m[1], +m[2]];
  const o = String(s || '').match(/(?:^|\D)([3-6]\d)(?:\s*см|\s*$)/); return o ? [+o[1], +o[1]] : null;
}
// Лише головні убори, шарфи, рукавиці: одяг, пледи й пінетки Talvi — дитячі, їх не чіпаємо
const HEAD_CATS = /^(1088|1122|1128|1136)$/;                    // категорії сайту: Prom, Rozetka, Kasta
const EPI_CATS = /^(3795|2418|2419|166|6467|7345|6585)$/;       // набори Епіцентру: шапки, шарфи, рукавиці, пов'язки, панамки, кепки
// → { a: 'kid' | 'both' | 'adult' | null (Talvi не каже), why }
function audience(desc, name, size) {
  const f = facts(desc), n = strip(name), sz = String(size || '');
  if (/вушанк|ушанк/i.test(n)) return { a: 'adult', why: 'вушанка' };
  if (/(?:^|[^а-яіїєґ])(?:жіноч|чоловіч(?!ок)|женск|мужск)/i.test(n)) return { a: 'adult', why: 'назва' };
  if (/дитяч|детск/i.test(sz) || /новонародж|новорожд|малюк|малыш/i.test(n)) return { a: 'kid', why: 'розмір/назва' };
  const adult = ADULT.test(f), teen = TEEN.test(f), kid = KID.test(f), r = sizeRange(sz);
  // Модель «і дітям, і дорослим», але конкретний розмір — малюковий (до 50 см): ця позиція дитяча
  if ((adult || teen) && r && r[1] <= 50) return { a: 'kid', why: 'малий розмір' };
  if (adult) return { a: kid ? 'both' : 'adult', why: 'опис' };
  if (teen) return { a: kid ? 'both' : 'adult', why: 'опис' };
  if (r && r[1] >= 56 && r[0] >= 50 || r && r[0] >= 54) return { a: 'both', why: 'розмір на дорослу голову' };
  if (kid || /\d\s*(?:-?х\s*)?(?:міс|мес|рок|рік|рочк|лет|год)/i.test(f)) return { a: 'kid', why: 'опис' };
  if (/універс|универс/i.test(sz) || (r && r[1] >= 56)) return { a: 'both', why: 'універсальний розмір' };
  return { a: null, why: 'Talvi не вказує' };
}

// ---- сайт Talvi ----
const fs = require('fs'), path = require('path');
let DB = null, IDM = null;
const norm = (x) => strip(x).toLowerCase().replace(/[’ʼ`]/g, "'");
const quoted = (x) => ((norm(x).match(/[«"]([^»"]+)[»"]/) || [])[1] || '').trim();
const kindOf = (x) => { const n = norm(x); return /комплект|набір/.test(n) ? 'к' : /пов'язк|чалм/.test(n) ? 'п' : /маніш/.test(n) ? 'м' : /хомут|снуд/.test(n) ? 'х' : /шарф|бактус/.test(n) ? 'ш' : /шолом/.test(n) ? 'о' : /рукавич|мітенк/.test(n) ? 'р' : /панам/.test(n) ? 'а' : /кепк/.test(n) ? 'е' : /косинк|бандан/.test(n) ? 'с' : 'ш-ка'; };
function siteOf(m) {
  const val = (t, f) => ((t.match(new RegExp('^\\|\\s*' + f + '\\s*:?\\s*\\|\\s*([^|]*)')) || [])[1] || '').trim();
  const age = val(m.age || '', 'Вік'), sex = val(m.sex || '', 'Стать'), fit = (m.fit || []).filter((x) => !NOISE.test(x)).join(' // ');
  let max = 0, kid = false, teen = false;
  age.split(/\s*,\s*/).forEach((a) => { const r = a.match(/(\d+)(?:\s*[-–]\s*(\d+))?(\+)?\s*(міс|рок|рік)/); if (!r) return; const y = /міс/.test(r[4]) ? 0 : r[3] ? 99 : +(r[2] || r[1]); if (y > max) max = y; if (y <= 12) kid = true; if (y > 12) teen = true; });
  const grown = max === 99 || /жінок|чоловік/i.test(sex) || ADULT.test(fit); if (TEEN.test(fit)) teen = true;
  if (KID.test(fit.replace(/фото з дитиною/gi, ''))) kid = true;
  return { a: grown || teen ? (kid ? 'both' : 'adult') : max || kid ? 'kid' : null, max, age, sex };
}
function load() {
  if (DB) return; DB = { k: {}, n: {} };
  try { const j = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '_data', 'talvi-age.json'), 'utf8')).models;
    Object.values(j).forEach((m) => { if (!m.ok) return; const r = siteOf(m); (m.k || []).forEach((c) => { DB.k[c] = r; }); const q = quoted(m.n); if (q) DB.n[q + '|' + kindOf(m.n)] = r; }); } catch (e) { console.log('talvi-audience: немає даних сайту Talvi — ' + e.message); }
  try { IDM = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '_data', 'site-idmap.json'), 'utf8')); } catch (e) { IDM = {}; }
}
function site(o, name) {
  load();
  const id = (o.match(/<offer id="([^"]+)"/) || [])[1] || '';
  const art = [id, (o.match(/<vendorCode>(?:<!\[CDATA\[)?\s*([^<\]\s]+)/) || [])[1], IDM[id], IDM[id.replace(/^98/, '')]].find((x) => /^TALVI-\d+-/.test(x || ''));
  return (art && DB.k[art.replace(/-\d+$/, '')]) || DB.n[quoted(name) + '|' + kindOf(name)] || null;
}
function decide(o, desc, name, size) {
  const base = audience(desc, name, size), s = site(o, name);
  if (!s || !s.a || base.why === 'вушанка' || base.why === 'назва' || base.why === 'розмір/назва') return base;
  const r = sizeRange(size);
  if (s.a !== 'kid') return r && r[0] !== r[1] && r[1] <= 50 ? { a: 'kid', why: 'малий розмір' } : { a: s.a, why: 'сайт Talvi' }; // одне число («48см») — Kasta обрізає діапазон 48–56, це не малий розмір
  // Talvi пише лише дитячий вік. 54–58 — уже доросла голова (Дмитро 22.12): від 6 років, а також унісекс саме 54–58 — без «Дитяча»; решта — як на сайті, дитячі.
  if (r && r[0] >= 54 && (s.max >= 6 || (r[1] >= 58 && /хлопц/i.test(s.sex)))) return { a: 'both', why: 'доросла голова 54+' };
  return { a: 'kid', why: 'сайт Talvi' };
}

// Назва без дитячих слів. «для дівчат» із назви самого Talvi лишаємо; «для дівчинки/хлопчика» дописувалось за кольором.
function clean(x, lang) {
  let y = x;
  if (lang === 'ua') y = y.replace(/^Дитяч(?:ий|а|е|і)\s+/, '').replace(/\s+для\s+(?:дівчинки|хлопчика)(?=[\s,(]|$)/g, '').replace(/([»"][^,]*?)\s+дитяч(?:ий|а|е|і)(?=[\s,]|$)/, '$1').replace(/^(\S+)\s+дитяч(?:ий|а|е|і)\s+/, '$1 ');
  else y = y.replace(/^Детск(?:ий|ая|ое|ие)\s+/, '').replace(/\s+(?:для\s+(?:девочки|мальчика)|на\s+(?:девочку|мальчика))(?=[\s,(]|$)/g, '').replace(/([»"][^,]*?)\s+детск(?:ий|ая|ое|ие)(?=[\s,]|$)/, '$1').replace(/^(\S+)\s+детск(?:ий|ая|ое|ие)\s+/, '$1 ');
  y = y.replace(/\s{2,}/g, ' ').trim();
  return y.charAt(0).toUpperCase() + y.slice(1);
}
const tagRe = (t) => new RegExp('(<' + t + '(?: [^>]*)?>(?:<!\\[CDATA\\[)?)([\\s\\S]*?)((?:\\]\\]>)?</' + t.split(' ')[0] + '>)');
const get = (o, t) => (o.match(tagRe(t)) || [])[2] || '';
function offerAudience(o) {
  const epi = /<attribute_set\b/.test(o);
  if (!/<vendor\b[^>]*>(?:<!\[CDATA\[)?\s*Talvi/i.test(o)) return null;
  const cat = epi ? (o.match(/<category code="(\d+)"/) || [])[1] : (o.match(/<categoryId>(\d+)/) || [])[1];
  if (!(epi ? EPI_CATS : HEAD_CATS).test(cat || '')) return null;
  const name = epi ? (o.match(/<name lang="ua">([^<]*)/) || [])[1] : get(o, 'name_ua') || get(o, 'name');
  const desc = epi ? (o.match(/<description lang="ua">([\s\S]*?)<\/description>/) || [])[1] : get(o, 'description_ua') || get(o, 'description');
  // Kasta віддає перше число діапазону («46см») — розмір надійніше взяти з назви, якщо він там є
  const p = (o.match(/<param\b[^>]*name="(?:Розмір виробника|Розмір дитячих шапок|Розмір)"[^>]*>(?:<!\[CDATA\[)?([^<\]]*)/) || [])[1] || '';
  const inName = (strip(name).match(/(\d{2}\s*[-–]\s*\d{2}|універсальний)(?:\s*(?:см|розмір))?/i) || [])[1];
  return decide(o, desc, name, inName || p);
}
const HINTS = [[/(обхват голови) дитини/g, '$1'], [/((?:обхват|охват) головы) ребенка/g, '$1']];
// Один товар: чистимо назви UA/RU і підказку з міркою. Дитячі позиції повертаємо без змін.
function fixOffer(o) {
  const r = offerAudience(o);
  if (!r || (r.a !== 'both' && r.a !== 'adult')) return o;
  let x = o;
  const put = (re, lang) => { x = x.replace(re, (m, a, v, b) => a + clean(v, lang) + b); };
  if (/<attribute_set\b/.test(o)) { put(/(<name lang="ua">)([^<]*)(<\/name>)/, 'ua'); put(/(<name lang="ru">)([^<]*)(<\/name>)/, 'ru'); }
  else { put(tagRe('name_ua'), 'ua'); put(/(<name>(?:<!\[CDATA\[)?)([\s\S]*?)((?:\]\]>)?<\/name>)/, 'ru'); }
  HINTS.forEach(([re, to]) => { x = x.replace(re, to); });
  return x;
}
// Увесь фід (Rozetka, Kasta). Якщо без «для дівчинки» назва збіглася б з іншою карткою — лишаємо стару (Rozetka не любить дублів).
function fixFeed(name, xml) {
  const rz = /rozetka/i.test(name), seen = new Map(), stat = { n: 0, dup: 0 };
  const re = /<offer\b[^>]*>[\s\S]*?<\/offer>/g;
  if (rz) for (const o of xml.match(re) || []) for (const t of ['name_ua', 'name']) { const k = t + get(o, t); seen.set(k, (seen.get(k) || 0) + 1); }
  const out = xml.replace(re, (o) => {
    const x = fixOffer(o); if (x === o) return o;
    if (rz) for (const t of ['name_ua', 'name']) { const k = t + get(x, t); if (get(x, t) !== get(o, t) && seen.get(k)) { stat.dup++; return o; } }
    if (rz) for (const t of ['name_ua', 'name']) seen.set(t + get(x, t), 1);
    if (get(x, 'name_ua') !== get(o, 'name_ua')) stat.n++;
    return x;
  });
  console.log('talvi-audience ' + name + ': назви без «дитяч…/для дівчинки» — ' + stat.n + (stat.dup ? ', лишено через дубль назви ' + stat.dup : ''));
  return out;
}
module.exports = { audience, siteOf, decide, facts, sizeRange, offerAudience, fixOffer, fixFeed };
