'use strict';
// 22.12.2026 (Дмитро: «а ключові слова ти змінював?»): ключові слова Talvi під дорослих покупців.
// 1) Моделі «для всіх»/дорослі: «жіноча шапка», «чоловіча шапка», «шапка вушанка жіноча» — лише якщо сам Talvi вказує «Для жінок»/«Для чоловіків»
//    (_data/talvi-age.json); «унісекс» — лише коли підходить обом; «для немовляти/новонароджених» — прибираємо.
// 2) RU-ключі, що лишились українською («теплий в'язаний», «стильна блакитний») — прибираємо, замість них фраза з російської назви.
const fs = require('fs'), path = require('path');
const TA = require('./talvi-audience');
const MAX = 1000;
const un = (s) => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&apos;|&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();
const tag = (o, t) => un((o.match(new RegExp('<' + t + '>([\\s\\S]*?)</' + t + '>')) || [])[1]);
const UKR = /[іїєґ]|(^|\s)(теплий|тепла|зимов\S*|в'язан\S*|в’язан\S*|стильна|базова|базовий|тоненька|утеплена|яскрава|хлопчик\S*|дівчин\S*|блакитн\S*|чорн(?:ий|а)|червон\S*|молочний|бежевий|коричневий|кавовий|помаранч\S*|темний|світл\S*|шолом|дитяч\S*|жіноч\S*|хутрян\S*|м'ята|бузок)(?=\s|$)|\s(?:та|з)\s/i;
const NEWB = /немовл|новонар|новорожд|малюк|малыш|младен/i;
const TYPES = [[/^(?:\S+\s+){0,3}(?:комплект|набір)/i, 'комплект', 'комплект', 0], [/шапк/i, 'шапка', 'шапка', 1], [/панам/i, 'панама', 'панама', 1], [/кепк/i, 'кепка', 'кепка', 1], [/шолом|шлем/i, 'шолом', 'шлем', 0], [/хомут/i, 'хомут', 'хомут', 0], [/снуд/i, 'снуд', 'снуд', 0], [/бактус/i, 'бактус', 'бактус', 0], [/шарф/i, 'шарф', 'шарф', 0], [/маніш|маниш/i, 'манішка', 'манишка', 1], [/пов'язк|повязк/i, "пов'язка", 'повязка', 1], [/мітенк|митенк/i, 'мітенки', 'митенки', 3], [/рукавич/i, 'рукавички', 'перчатки', 3]];
const W = { ua: ['жіночий', 'жіноча', '', 'жіночі'], ru: ['женский', 'женская', '', 'женские'] }, M = { ua: ['чоловічий', 'чоловіча', '', 'чоловічі'], ru: ['мужской', 'мужская', '', 'мужские'] };
const Z = { ua: ['зимовий', 'зимова', '', 'зимові'], ru: ['зимний', 'зимняя', '', 'зимние'] }, V = { ua: ["в'язаний", "в'язана", '', "в'язані"], ru: ['вязаный', 'вязаная', '', 'вязаные'] };
let SEX = null;
function sexOf(o, name) {
  if (!SEX) { SEX = { k: {}, n: {} }; try { Object.values(JSON.parse(fs.readFileSync(path.join(__dirname, '..', '_data', 'talvi-age.json'), 'utf8')).models).forEach((m) => { const s = ((m.sex || '').match(/Стать\s*:?\s*\|\s*([^|]*)/) || [])[1] || ''; (m.k || []).forEach((c) => { if (/^TALVI-\d+$/.test(c)) SEX.k[c] = s; }); }); } catch (e) { console.log('talvi-keywords: ' + e.message); } }
  const s = SEX.k[(tag(o, 'vendorCode').match(/^TALVI-\d+/) || [])[0]] || '', ush = /вушанк/i.test(name); // «Вушанка»: на сайті Talvi — для всіх
  return { w: ush || /жінок/i.test(s) || /(^|\s)жіноч/i.test(name), m: ush || /чоловік/i.test(s) || /(^|\s)чоловіч(?!ок)/i.test(name) };
}
function list(o, lang) { return tag(o, lang === 'ua' ? 'keywords_ua' : 'keywords').split(/\s*,\s*/).filter(Boolean); }
function forOffer(o) {
  if (!/^Talvi$/i.test(tag(o, 'vendor'))) return null;
  const ua = tag(o, 'name_ua'), ru = tag(o, 'name'), a = (TA.offerAudience(o) || {}).a, grown = a === 'both' || a === 'adult', out = {};
  const sx = grown ? sexOf(o, ua) : null, t = TYPES.find((x) => x[0].test(ua));
  for (const lang of ['ua', 'ru']) {
    const nm = lang === 'ua' ? ua : ru; let ex = list(o, lang), add = [];
    if (lang === 'ru') ex = ex.filter((k) => !UKR.test(k));
    const head = nm.replace(/\s*[«"].*$/, '').replace(/,.*$/, '').replace(/^(дитяч|детск)\S*\s+/i, '').toLowerCase().trim(), model = ((nm.match(/[«"]([^»"]+)/) || [])[1] || '').toLowerCase();
    if (grown && t) {
      const N = lang === 'ua' ? t[1] : t[2], g = t[3];
      ex = ex.filter((k) => !NEWB.test(k) && !/унісекс|унисекс/i.test(k) && !(g !== undefined && t[1] !== 'комплект' && /маниш|маніш|снуд|панам/i.test(k) && !t[0].test(k)));
      const base = /вушанк/i.test(ua) ? [lang === 'ua' ? 'шапка вушанка' : 'шапка ушанка', N] : [N];
      base.forEach((B) => { if (sx.w) { add.push(W[lang][g] + ' ' + B, B + ' ' + W[lang][g]); } if (sx.m) { add.push(M[lang][g] + ' ' + B, B + ' ' + M[lang][g]); } if (sx.w && sx.m) add.push(B + (lang === 'ua' ? ' унісекс' : ' унисекс')); });
      if (base.length > 1) add.unshift(base[0]);
      const win = /зимов|утепл|тепл|хутр|фліс/i.test(ua), knit = /в['’]язан/i.test(ua);
      [[win, Z], [knit, V]].forEach(([on, D]) => { if (!on) return; if (sx.w) add.push(W[lang][g] + ' ' + D[lang][g] + ' ' + N); if (sx.m) add.push(M[lang][g] + ' ' + D[lang][g] + ' ' + N); });
    }
    if (lang === 'ru' && head && !UKR.test(head)) add.push(head, model && t ? t[2] + ' ' + model : '');
    const seen = new Set(), res = []; let len = 0;
    for (const k of [...add, ...ex]) { const x = k.replace(/\s+/g, ' ').trim(), l = x.toLowerCase(); if (x.length < 3 || seen.has(l) || x.split(' ').length > 6 || len + x.length + 2 > MAX) continue; seen.add(l); res.push(x); len += x.length + 2; }
    out[lang] = res;
  }
  return out;
}
function fix(xml) {
  let n = 0;
  const out = xml.replace(/<offer\b[^>]*>[\s\S]*?<\/offer>/g, (o) => {
    let r; try { r = forOffer(o); } catch (e) { return o; } if (!r) return o; let x = o;
    for (const [t, l] of [['keywords_ua', 'ua'], ['keywords', 'ru']]) if (r[l].length) x = x.replace(new RegExp('<' + t + '>[\\s\\S]*?</' + t + '>'), () => '<' + t + '>' + r[l].join(', ').replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</' + t + '>');
    if (x !== o) n++; return x;
  });
  console.log('talvi-keywords: ключові слова оновлено — ' + n); return out;
}
module.exports = { fix };
