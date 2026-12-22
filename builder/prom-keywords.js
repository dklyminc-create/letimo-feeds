'use strict';
// Ключові слова Prom за РЕАЛЬНИМИ запитами покупців (автопідказки Prom, зібрано 17.12.2026: ~650 дитячих запитів, 97% — російською).
// Шаблони: «[дитячий] тип», «тип для дівчинки/хлопчика/новонароджених», «зимовий тип», «тип 98», «тип на флісі», «білий тип дитячий».
// Додає фрази до наявних <keywords>/<keywords_ua> (не замінює), прибирає сміття на кшталт «тоненька рокко».
// Нічого не вигадує: усе береться з назви й характеристик (Стать, Сезон, Тип тканини, Розмір, Колір).
const TA = require('./talvi-audience'); // 22.12.2026: моделі Talvi для дорослих/для всіх — і ключові слова відповідні
const VENDORS = /^(MagBaby|Talvi|ДоРечі|LETIMO|Timi|Timi Tex|Apawwa|Findik|Clibee)$/;
const MAX_LEN = 1000;

const ADJ = /^(зимн|зимов|демисезон|демісезон|вязан|в'язан|утеплен|базов|тонк|тоненьк|хлопков|бавовнян|флисов|флісов|велюров|муслинов|муслінов|двухслойн|двошарьов|однослойн|одношарьов|тепл|мягк|м'як|трикотажн|летн|літн|весенн|весня|осенн|осінн|нарядн|святков|праздничн|новогодн|новорічн|махров|вельветов|джинсов|спортивн|домашн|ажурн|плюшев|хутрян|меховой|меховые|шерстян|вовнян|льнян|кашемир|акрилов|универсальн|універсальн|классическ|класичн|пухов|двусторон|двосторон|різдвян|євро(?!-)|евро(?!-)|комфортн|стильн|модн|красив|гарн|котон|однотон|двойн|подвійн|батист|свобод|вільн|растущ|зростаюч|тройн|потрійн|стеган|стьоба|мехов|хлопчатобум|удлинен|подовжен|подростков|підлітков|пушист|пухнаст|безразмер|безрозмір|тренировоч|тренувальн|комбинирован|комбінован|универс|поліестер|полиэстер|акрил|шерст|вовн|косичк|рубчик|ребристый|ребрист|двошар|мінімаліст|минимализм|мил(?!ан)|ніжн|нежн|яскр|ярк|сатин|перфор|церков|церковн|флісом|флисом|рисунк|крестьян|одношар|дитяч|детск)/i;
const ADULT = /^(женск|жіноч|мужск|чоловіч(?!ок))/i;
const ADJ_END = /(ая|яя|ый|ий|ой|ое|ее|ые|ие|ую|ых|их|ій)$/;
const PLURAL_N = /(ы|и)$/;
const NEUTER = /^(боди|худи|пальто|кимоно|бодік)$/i;
const NO_KID_NOUN = /^(сумка|накидка|муфта|хустка|платок|контейнер|халат|рушник|полотенце)$/i; // «Детский халат» теж ок, але «Детская муфта» — ні (див. titles)
const GIFT_N = /^(конверт|плед|комплект|набор|набір|комбинезон|комбінезон|человечек|чоловічок|боди|боді|шапка|шапочка|пеленка|пелюшка|кокон|распашонка|ползунки|повзунки|чепчик|царапки|одеяло|ковдра|халат)/i;

const kids = {
  ru: { m: 'детский', f: 'детская', n: 'детское', p: 'детские' },
  ua: { m: 'дитячий', f: 'дитяча', n: 'дитяче', p: 'дитячі' }
};
const SEAS = {
  ru: { winter: ['зимний', 'зимняя', 'зимнее', 'зимние'], demi: ['демисезонный', 'демисезонная', 'демисезонное', 'демисезонные'], warm: ['теплый', 'теплая', 'теплое', 'теплые'] },
  ua: { winter: ['зимовий', 'зимова', 'зимове', 'зимові'], demi: ['демісезонний', 'демісезонна', 'демісезонне', 'демісезонні'], warm: ['теплий', 'тепла', 'тепле', 'теплі'] }
};
const FAB = [
  [/фліс|флис/i, ['флисовый', 'флисовая', 'флисовое', 'флисовые'], ['флісовий', 'флісова', 'флісове', 'флісові'], 'на флисе', 'на флісі'],
  [/велюр/i, ['велюровый', 'велюровая', 'велюровое', 'велюровые'], ['велюровий', 'велюрова', 'велюрове', 'велюрові'], 'из велюра', 'з велюру'],
  [/бавовн|хлопок|хлопк/i, ['хлопковый', 'хлопковая', 'хлопковое', 'хлопковые'], ['бавовняний', 'бавовняна', 'бавовняне', 'бавовняні'], 'из хлопка', 'з бавовни'],
  [/муслін|муслин/i, ['муслиновый', 'муслиновая', 'муслиновое', 'муслиновые'], ['мусліновий', 'муслінова', 'муслінове', 'муслінові'], 'из муслина', 'з мусліну']
];

function tag(o, t) {
  const m = o.match(new RegExp('<' + t + '>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</' + t + '>'));
  return m ? m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim() : '';
}
function param(o, n) {
  const m = o.match(new RegExp('<param name="' + n.replace(/[()]/g, '\\$&') + '"[^>]*>([^<]*)</param>'));
  return m ? m[1].trim() : '';
}
function gender(noun) {
  const w = noun.toLowerCase().replace(/-.*$/, '');
  if (NEUTER.test(w)) return 'n';
  if (/[аяa]$/.test(w)) return 'f';
  if (/[оеє]$/.test(w)) return 'n';
  if (PLURAL_N.test(w)) return 'p';
  return 'm';
}
const IDX = { m: 0, f: 1, n: 2, p: 3 };
// узгодження прикметника-кольору з родом: тільки регулярні -ый/-ой/-ий/-ій
function agreeAdj(a, g, lang) {
  const x = a.toLowerCase();
  if (g === 'm') return x;
  if (lang === 'ru') {
    const mm = x.match(/^(.*?)(ый|ой|ий)$/); if (!mm) return null;
    const soft = /[нл]$/.test(mm[1]) && mm[2] === 'ий';
    const hush = /[жшчщгкх]$/.test(mm[1]);
    if (g === 'f') return mm[1] + (soft ? 'яя' : 'ая');
    if (g === 'n') return mm[1] + (soft ? 'ее' : (mm[2] === 'ой' ? 'ое' : 'ое'));
    return mm[1] + (soft || hush ? 'ие' : 'ые');
  }
  const mm = x.match(/^(.*?)(ий|ій)$/); if (!mm) return null;
  const sf = mm[2] === 'ій';
  if (g === 'f') return mm[1] + (sf ? 'я' : 'а');
  if (g === 'n') return mm[1] + (sf ? 'є' : 'е');
  return mm[1] + 'і';
}
// лише базові кольори, які реально шукають («біла футболка дитяча»); «светло-ментоловый» ніхто не шукає
const BASIC_COLOR = /^(белый|черный|чёрный|серый|синий|голубой|розовый|красный|зеленый|зелёный|желтый|жёлтый|оранжевый|коричневый|бежевый|молочный|фиолетовый|бордовый|мятный|лавандовый|малиновый|персиковый|салатовый|темно-синий|білий|чорний|сірий|синій|блакитний|рожевий|червоний|зелений|жовтий|помаранчевий|коричневий|бежевий|молочний|фіолетовий|бордовий|м'ятний|лавандовий|малиновий|персиковий|салатовий|темно-синій)$/;
function findColor(name) {
  const segs = name.split(',').map(function (s) { return s.trim(); }).slice(1);
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i].toLowerCase();
    if (/\d|для|«|"/.test(s) || s.split(/\s+/).length > 2) continue;
    if (BASIC_COLOR.test(s)) return s;
  }
  return '';
}
function nounOf(name) {
  name = name.replace(/[’ʼ`]/g, "'");
  const head = name.replace(/^(Детск\S*|Дитяч\S*)\s+/i, '').split(/[«"(,]/)[0].trim();
  const ws = head.split(/\s+/).filter(Boolean);
  for (const w0 of ws) {
    const w = w0.replace(/[.:!]/g, '').toLowerCase();
    if (!/^[а-яіїєґё'-]{3,}$/.test(w)) return '';
    if (/^(для|из|з|із|на|с|в|у|и|та|і)$/.test(w)) return '';
    if (ADULT.test(w)) return '';
    if (ADJ.test(w) || ADJ_END.test(w)) continue;
    return w;
  }
  return '';
}

function build(o, lang) {
  const ru = lang === 'ru';
  const name = ru ? (tag(o, 'name') || tag(o, 'name_ua')) : tag(o, 'name_ua');
  if (!name) return [];
  const N = nounOf(name);
  if (!N) return [];
  const g = gender(N);
  const K = kids[lang][g];
  const out = [];
  const add = function (x) { x = String(x).replace(/\s+/g, ' ').trim(); if (x && !/[&<>]/.test(x)) out.push(x); };
  const kidOK = !NO_KID_NOUN.test(N) || /^халат$/.test(N);

  const sx = (param(o, 'Стать') + ' ' + name).toLowerCase();
  const girl = /дівч|девоч/.test(sx), boy = /хлопч|мальч/.test(sx), uni = /унісекс|унисекс/.test(sx);
  const sizeM = param(o, 'Розмір дитячого одягу (за зростом)').match(/^(\d{2,3})/);
  const size = sizeM ? +sizeM[1] : 0;
  const isHeadwear = /^(шапка|шапочка|панама|кепка|шлем|шолом|балаклава|повязка|пов'язка|чепчик|ушанка|вушанка|бини|біні)/.test(N);
  const lower = name.toLowerCase();
  const newborn = (size && size <= 62) || /новорожд|новонарод|\b0-[123]\s*(мес|міс)/.test(lower);
  const baby = size && size <= 86;
  const season = (param(o, 'Сезон') + ' ' + lower).toLowerCase();
  const winter = /зим|утепл|на флисе|на флісі|меху|хутр/.test(season);
  const demi = /демис|демі|осен|осін|весен|весн/.test(season);
  const S = SEAS[lang];
  const fabTxt = (param(o, 'Тип тканини') + ' ' + param(o, 'Матеріал верху') + ' ' + lower).toLowerCase();

  // 1) «детский X» / «X детский»
  if (kidOK) { add(K + ' ' + N); add(N + ' ' + K); }
  // 2) для кого
  const forWho = function (x) {
    const pre = kidOK ? [N, K + ' ' + N] : [N];
    pre.forEach(function (base) { add(base + (ru ? ' для ' : ' для ') + x[0]); if (x[1]) add(base + ' ' + x[1]); });
  };
  if (girl || uni) forWho(ru ? ['девочки', 'на девочку'] : ['дівчинки', 'на дівчинку']);
  if (boy || uni) forWho(ru ? ['мальчика', 'на мальчика'] : ['хлопчика', 'на хлопчика']);
  // 3) новонароджені / малюки
  if (newborn) {
    ['для новорожденных', 'для новорожденного'].forEach(function (t) { add(N + ' ' + (ru ? t : t.replace('новорожденных', 'новонароджених').replace('новорожденного', 'новонародженого'))); });
    if (kidOK) add(K + ' ' + N + ' ' + (ru ? 'для новорожденных' : 'для новонароджених'));
    if (GIFT_N.test(N)) { add(N + (ru ? ' на выписку' : ' на виписку')); add(N + (ru ? ' в роддом' : ' у пологовий')); }
  } else if (baby) {
    add(N + (ru ? ' для малышей' : ' для малюків'));
  }
  // 4) сезон / тепло
  const ai = IDX[g];
  if (winter) { add(S.winter[ai] + ' ' + N); add(N + (ru ? ' на зиму' : ' на зиму')); if (kidOK) add(K + ' ' + S.winter[ai] + ' ' + N); add(S.warm[ai] + ' ' + N); }
  else if (demi) { add(S.demi[ai] + ' ' + N); add(N + (ru ? ' на осень' : ' на осінь')); }
  // 5) тканина
  FAB.forEach(function (f) {
    if (f[0].test(fabTxt)) {
      const adj = ru ? f[1][ai] : f[2][ai];
      add(adj + ' ' + N); add(N + ' ' + (ru ? f[3] : f[4]));
      if (kidOK) add(K + ' ' + adj + ' ' + N);
    }
  });
  // 6) розмір (одяг, не головні убори)
  if (size && !isHeadwear) {
    add(N + ' ' + size); if (kidOK) add(K + ' ' + N + ' ' + size);
    add(N + ' ' + size + ' ' + (ru ? 'размер' : 'розмір'));
  }
  // 7) колір + дитячий
  const col = findColor(name);
  if (col && kidOK) { const ac = agreeAdj(col, g, lang); if (ac) { add(ac + ' ' + N + ' ' + K.replace(/^(.)/, '$1')); add(ac + ' ' + K + ' ' + N); } }
  // 8) новорічне
  if (/новогод|новорічн/.test(lower)) add((ru ? ['новогодний', 'новогодняя', 'новогоднее', 'новогодние'] : ['новорічний', 'новорічна', 'новорічне', 'новорічні'])[ai] + ' ' + N);
  // 9) комплекти шапка + снуд/хомут/шарф
  if (/комплект|набор|набір/.test(lower) && /шапк/.test(lower) && /(снуд|хомут|шарф)/.test(lower)) {
    const sc = /хомут/.test(lower) ? 'хомут' : (/шарф/.test(lower) ? 'шарф' : 'снуд');
    add('комплект шапка ' + sc); add(ru ? ('детский комплект шапка ' + sc) : ('дитячий комплект шапка ' + sc)); add('комплект шапка ' + sc + ' ' + (ru ? 'детский' : 'дитячий'));
  }
  return out;
}

// сміття у наявних ключових: «тоненька», «тоненька рокко», «тоненька talvi» (прикметник + модель/бренд)
function isJunk(ph, brand, model) {
  const ws = ph.toLowerCase().split(/\s+/);
  if (!ADJ.test(ws[0])) return false;
  if (ws.length === 1) return true;
  const rest = ws.slice(1).join(' ');
  const b = brand.toLowerCase(), m = model.toLowerCase();
  return rest === b || rest === m || rest === b + ' ' + m || rest === m + ' ' + b;
}

function merge(existing, extra, brand, model) {
  const seen = {}, out = [];
  let len = 0;
  const put = function (x) {
    const k = x.toLowerCase();
    if (!x || x.length < 3 || seen[k] || x.split(/\s+/).length > 6) return;
    if (len + x.length + 2 > MAX_LEN) return;
    seen[k] = 1; out.push(x); len += x.length + 2;
  };
  existing.filter(function (x) { return !isJunk(x, brand, model); }).forEach(put);
  extra.forEach(put);
  return out;
}

function fix(xml, stats) {
  stats = stats || {};
  return xml.replace(/<offer\b[^>]*>[\s\S]*?<\/offer>/g, function (o) {
    const vendor = tag(o, 'vendor');
    if (!VENDORS.test(vendor)) return o;
    const aud = (TA.offerAudience(o) || {}).a;
    try {
      const names = { ru: tag(o, 'name') || tag(o, 'name_ua'), ua: tag(o, 'name_ua') };
      ['ru', 'ua'].forEach(function (lang) {
        const t = lang === 'ru' ? 'keywords' : 'keywords_ua';
        const m = o.match(new RegExp('<' + t + '>([\\s\\S]*?)</' + t + '>'));
        if (!m) return;
        const ex = m[1].replace(/&amp;/g, '&').split(/\s*,\s*/).filter(Boolean);
        const q = names[lang].match(/[«"]([^»"]{2,30})[»"]/);
        let ex2 = ex, bl = build(o, lang);
        if (aud === 'both' || aud === 'adult') {
          const N = nounOf(names[lang]);
          const grown = N ? (lang === 'ru' ? [N + ' для взрослых', N + ' унисекс', N + ' talvi'] : [N + ' для дорослих', N + ' унісекс', N + ' talvi']) : [];
          const kidRe = /дитяч|дитин|дітей|малюк|немовл|новонар|дівчин|хлопчик|детск|ребен|детей|малыш|новорож|девоч|мальч/i;
          if (aud === 'adult') { ex2 = ex.filter((k) => !kidRe.test(k)); bl = bl.filter((k) => !kidRe.test(k)); }
          if (/жіноч|женск|чоловіч|мужск/i.test(names[lang])) grown.splice(1, 1);
          ex2 = grown.concat(ex2);
        }
        const next = merge(ex2, bl, vendor, q ? q[1] : '');
        const added = next.length - ex.length;
        stats[lang] = (stats[lang] || 0) + (next.join(', ') !== ex.join(', ') ? 1 : 0);
        stats['added_' + lang] = (stats['added_' + lang] || 0) + added;
        o = o.replace(m[0], '<' + t + '>' + next.join(', ').replace(/&/g, '&amp;') + '</' + t + '>');
      });
    } catch (e) { stats.err = (stats.err || 0) + 1; }
    return o;
  });
}

module.exports = { fix, build, nounOf, gender };
