// 02.12.2026 (Дмитро): назви власного складу під пошукові запити — «ромпер рожевий для дівчинки», «костюм для новонароджених».
// Працює лише у фідах маркетплейсів (сайт не чіпаємо): бере назву з експорту сайту й додає те, що люди пишуть у пошуку.
//  • стать — ТІЛЬКИ за кольором товару: рожеві/малинові/бузкові → «для дівчинки», сині/блакитні → «для хлопчика»;
//    бежеві, білі, сірі, чорні тощо — без статі (не вигадуємо);
//  • «для новонароджених» — одяг, у якого вся модель (група) у розмірах до 68 см;
//  • вік у дужках за зростом: 62 см → «(0-3 міс)», якщо віку в назві ще немає;
//  • взуття: англійський колір у назві (Pink, Black) → український («рожеві», «чорні»).
// Російська назва змінюється так само, якщо вона вже російська; якщо там досі українська — її перекладе translateRu (ru-todo.json).
const SEO_OWN_RX_ = /^(LETIMO|Talvi|Timi Tex|Apawwa|Clibee|American Club)$/i;
const SEO_GIRL_RX_ = /(рожев|малинов|фукс|бузков|лаванд|пудров|персиков|лілов|розов|сиренев|pink|fuchsia|lilac|rose\b)/i;
const SEO_BOY_RX_ = /(синій|синя|синє|сині|синий|синяя|синие|блакитн|голуб|navy|\bblue\b)/i;
const SEO_HAS_RX_ = /(для (хлопчик|дівчин|новонародж|немовлят|малюк|мальчик|девоч|новорожд|младен|малыш)|унісекс|унисекс)/i;
const SEO_AGE_ = { 50: ['0-1 міс', '0-1 мес'], 56: ['0-1 міс', '0-1 мес'], 62: ['0-3 міс', '0-3 мес'], 68: ['3-6 міс', '3-6 мес'], 74: ['6-9 міс', '6-9 мес'],
  80: ['9-12 міс', '9-12 мес'], 86: ['12-18 міс', '12-18 мес'], 92: ['1,5-2 роки', '1,5-2 года'], 98: ['2-3 роки', '2-3 года'], 104: ['3-4 роки', '3-4 года'] };
// взуття — множина: «черевики рожеві»
const SEO_SHOE_COL_ = [[/\bblack\b/i, 'чорні', 'черные'], [/\bfuchsia\b/i, 'кольору фуксія', 'цвета фуксия'], [/\bpink\b/i, 'рожеві', 'розовые'], [/\bbeige\b/i, 'бежеві', 'бежевые'],
  [/\bwhite\b/i, 'білі', 'белые'], [/\bcamel\b/i, 'коричневі', 'коричневые'], [/\bbrown\b/i, 'коричневі', 'коричневые'], [/\bgr[ae]y\b/i, 'сірі', 'серые'],
  [/\bnavy\b/i, 'темно-сині', 'темно-синие'], [/\bblue\b/i, 'сині', 'синие'], [/\bred\b/i, 'червоні', 'красные'], [/\bgreen\b/i, 'зелені', 'зеленые']];

function seoTag_(b, t) { const m = b.match(new RegExp('<' + t + '>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</' + t + '>')); return m ? m[1].trim() : ''; }
function seoParam_(b, names) { for (let i = 0; i < names.length; i++) { const m = b.match(new RegExp('<param name="' + names[i] + '">([^<]*)</param>')); if (m && m[1].trim()) return m[1].trim(); } return ''; }
function seoSize_(b, name) {
  const p = seoParam_(b, ['Розмір дитячого одягу \\(за зростом\\)', 'Розмір', 'Размер']);
  const m = (p.match(/^(\d{2,3})\b/) || name.match(/[,\s](\d{2,3})\s*см\b/) || name.match(/[,\s](\d{2,3})\s*\(\d/) || []);
  const n = Number(m[1] || 0); return n >= 44 && n <= 110 ? n : 0;
}
// вставка фрази перед першою «деталлю» назви: лапки, «з/на/с», кома або бренд
function seoInsert_(n, phrase, vendor, ru) {
  const cands = [' «', ' "', ru ? ' с ' : ' з ', ru ? ' со ' : ' із ', ru ? ' из ' : ' у ', ' на ', ' без ', ', '];
  if (vendor) cands.push(' ' + vendor);
  cands.push(ru ? ' Тими' : ' Тімі');
  let pos = -1;
  cands.forEach(function (c) { const i = n.indexOf(c); if (i > 0 && (pos < 0 || i < pos)) pos = i; });
  return pos < 0 ? n + ' ' + phrase : n.slice(0, pos) + ' ' + phrase + n.slice(pos);
}
function seoOne_(n, ru, o) {
  if (!n) return n;
  let s = n;
  if (ru) s = s.replace(/(^|[^А-Яа-яЁё])[Мм]ужчин(а|ы|ок)(?=[^А-Яа-яЁё]|$)/g, '$1Человечек'); // кривий автопереклад «чоловічок» на сайті
  // взуття: англійський колір → український після моделі
  if (o.shoe) {
    for (let i = 0; i < SEO_SHOE_COL_.length; i++) {
      const c = SEO_SHOE_COL_[i];
      if (c[0].test(s)) { s = s.replace(c[0], '').replace(/\s+,/g, ',').replace(/\s{2,}/g, ' ').trim(); const col = ru ? c[2] : c[1];
        s = /,\s*(розмір|размер)\s*\d/i.test(s) ? s.replace(/,\s*(розмір|размер)(\s*\d)/i, ', ' + col + ', $1$2') : s + ', ' + col; break; }
    }
  }
  // стать / новонароджені
  const nb = o.newborn, g = o.gender;
  if (!SEO_HAS_RX_.test(s) && (g || nb)) {
    const ph = ru
      ? (g === 'girl' ? (nb ? 'для новорожденной девочки' : 'для девочки') : g === 'boy' ? (nb ? 'для новорожденного мальчика' : 'для мальчика') : 'для новорожденных')
      : (g === 'girl' ? (nb ? 'для новонародженої дівчинки' : 'для дівчинки') : g === 'boy' ? (nb ? 'для новонародженого хлопчика' : 'для хлопчика') : 'для новонароджених');
    s = seoInsert_(s, ph, o.vendor, ru);
  } else if (g && /для (новонароджених|новорожденных)/i.test(s) && !/(хлопчик|дівчин|мальчик|девоч)/i.test(s)) {
    s = ru ? s.replace(/для новорожденных/i, g === 'girl' ? 'для новорожденной девочки' : 'для новорожденного мальчика')
           : s.replace(/для новонароджених/i, g === 'girl' ? 'для новонародженої дівчинки' : 'для новонародженого хлопчика');
  }
  // вік у дужках після розміру (лише одяг)
  if (o.age && !/\d\s*(міс|мес|рок|рік|год|лет)/i.test(s)) {
    const a = ru ? o.age[1] : o.age[0];
    const rx = new RegExp('(\\b' + o.size + '\\s*см)');
    s = rx.test(s) ? s.replace(rx, '$1 (' + a + ')') : s;
  }
  return s.replace(/\s{2,}/g, ' ').trim();
}

function seoNames_(xml) {
  const t0 = Date.now();
  // 1-й прохід: найбільший розмір одягу в кожній моделі (group_id) — «для новонароджених» лише якщо вся модель до 68 см
  const gMax = {};
  xml.replace(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, function (all, attrs, body) {
    const v = seoTag_(body, 'vendor'); if (!SEO_OWN_RX_.test(v)) return all;
    const g = (attrs.match(/group_id="(\d+)"/) || [])[1] || ''; if (!g) return all;
    const sz = seoSize_(body, seoTag_(body, 'name_ua'));
    gMax[g] = Math.max(gMax[g] || 0, sz || 999);
    return all;
  });
  let changed = 0; const samples = [];
  const out = xml.replace(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, function (all, attrs, body) {
    const vendor = seoTag_(body, 'vendor'); if (!SEO_OWN_RX_.test(vendor)) return all;
    const ua = seoTag_(body, 'name_ua'), ruN = seoTag_(body, 'name');
    const cat = (body.match(/<categoryId>(\d+)<\/categoryId>/) || [])[1] || '';
    const shoe = cat === '1168';
    const clothing = typeof CLOTHING !== 'undefined' && CLOTHING.indexOf(cat) >= 0;
    const colTxt = [seoParam_(body, ['Колір', 'Відтінок', 'Цвет']), seoParam_(body, ['Відтінок']), ua.replace(/\([^)]*\)/g, '')].join(' ');
    const girl = SEO_GIRL_RX_.test(colTxt), boy = SEO_BOY_RX_.test(colTxt);
    const gender = girl && !boy ? 'girl' : boy && !girl ? 'boy' : '';
    const size = clothing ? seoSize_(body, ua) : 0;
    const g = (attrs.match(/group_id="(\d+)"/) || [])[1] || '';
    const newborn = clothing && !!size && (gMax[g] || size) <= 68;
    const o = { vendor: vendor, shoe: shoe, gender: gender, newborn: newborn, size: size, age: size ? SEO_AGE_[size] : null };
    const ua2 = seoOne_(ua, false, o);
    const ruIsRu = ruN && ruN !== ua && !/[іїєґІЇЄҐ]/.test(ruN);
    const ru2 = ruIsRu ? seoOne_(ruN, true, o) : ua2; // українська в RU-полі → перекладе translateRu
    if (ua2 === ua && ru2 === ruN) return all;
    changed++; if (samples.length < 40) samples.push(ua + ' → ' + ua2);
    let b = body.replace(/<name_ua>[\s\S]*?<\/name_ua>/, '<name_ua><![CDATA[' + ua2 + ']]></name_ua>');
    b = /<name>/.test(b) ? b.replace(/<name>[\s\S]*?<\/name>/, '<name><![CDATA[' + ru2 + ']]></name>') : b;
    return '<offer' + attrs + '>' + b + '</offer>';
  });
  SEO_LAST_ = { changed: changed, samples: samples };
  Logger.log('SEO-назви власного складу: змінено ' + changed + ' (' + (Date.now() - t0) + ' мс)');
  return out;
}
var SEO_LAST_ = null;
