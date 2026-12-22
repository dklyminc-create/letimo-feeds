'use strict';
// 22.12.2026 (Дмитро: «перевір всі одразу»): остання чистка назв і ключових слів Prom для всіх брендів.
// • обірвані фрази («шапка сиза до», «плед на виписку та»), дужки, ключі з одного прикметника («мужской»), повтори — прибираємо;
// • українські слова в RU-назвах/ключах і російські в UA (MagBaby «Детские повзуни», Talvi «дымок») — точними замінами;
// • замало ключів (<5) — додаємо фрази з самої назви.
const un = (s) => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&apos;|&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();
const tag = (o, t) => un((o.match(new RegExp('<' + t + '>([\\s\\S]*?)</' + t + '>')) || [])[1]);
const E = '(?![а-яёіїєґ\'])', S = '(^|[^а-яёіїєґ])';
const w = (a) => new RegExp(S + a + E, 'gi');
const keep = (to) => (m, p) => { const c = m.slice(p.length); return p + (c[0] === c[0].toUpperCase() && c[0] !== c[0].toLowerCase() ? to[0].toUpperCase() + to.slice(1) : to); };
const TO_RU = [['штани-повзуни', 'штаны-ползунки'], ['повзуни', 'ползунки'], ['повзунки', 'ползунки'], ['слинявчики', 'слюнявчики'], ['слинявчика', 'слюнявчика'], ['слинявчик', 'слюнявчик'], ['темний таш', 'темный таш'], ['світлий таш', 'светлый таш'], ['рожевий', 'розовый'], ['бежевий', 'бежевый'], ['блакитний', 'голубой'], ['молочний', 'молочный'], ['сірий', 'серый'], ['білий', 'белый'], ['демесезонний', 'демисезонная'], ['демісезонний', 'демисезонная'], ['бавовняна рібана', 'хлопковая рибана'], ['рібана', 'рибана'], ['з причіпом', 'с прицепом'], ['ліо', 'лио'], ['коричневий', 'коричневый'], ['чорний', 'черный'], ['зелений', 'зеленый'], ['монишка', 'манишка'], ['монишки', 'манишки'], ['одношаровая', 'однослойная'], ['одношаровый', 'однослойный']].map(([a, b]) => [w(a), keep(b)]);
const TO_UA = [['дымок', 'димок'], ['т[ёе]мно-синий', 'темно-синій'], ['лавандовый', 'лавандовий'], ['бежевый', 'бежевий'], ['молочный', 'молочний'], ['черный', 'чорний'], ['белый', 'білий'], ['серый', 'сірий'], ['розовый', 'рожевий'], ['голубой', 'блакитний']].map(([a, b]) => [w(a), keep(b)]);
const MIS = (s) => s.replace(/(\d)\s*міс(?=[.\s)]|$)/g, '$1 мес').replace(/(\d)\s*роки?(?=[.\s)]|$)/g, '$1 года').replace(/(\d)\s*років(?=[.\s)]|$)/g, '$1 лет');
const sub = (s, R) => R.reduce((a, [re, to]) => a.replace(re, to), s);
const CUT = /(\s(?:в|с|з|із|на|для|и|і|та|у|из|від|от|до|по|под|під|без|не))+$/i;
const BAD = /[<>#[\]]|undefined|\?\?|^(?:в|с|з|із|и|і|та|у|из|від|от|до)\s/i;
const ONE = /^[а-яёіїєґ'-]+(?:ая|яя|ый|ий|ой|ое|ее|ые|ие|ова|ева|на|ша)$/i, NOUN1 = /^(пижама|піжама|пелена|манишка|манішка|машина|картина|глина|перина|корзина|кабина|резина|каша|чаша|груша|миша)$/i;
const isAdj1 = (k) => !/\s/.test(k) && !NOUN1.test(k) && /(?:ая|яя|ый|ий|ой|ое|ее|ые|ие)$/i.test(k) || /^(?:дитяча|зимова|чоловіча|жіноча|розвивальна|автоматична|пізнавальна|в'язана|тепла|стильна|базова|хутряна)$/i.test(k);
function keys(list, name, lang) {
  const brand = [], out = [], seen = new Set();
  const put = (k) => { const l = k.toLowerCase(); if (k.length < 3 || seen.has(l)) return; seen.add(l); out.push(k); };
  list.forEach((k) => {
    let x = sub(k, lang === 'ru' ? TO_RU : TO_UA)
      .replace(/\(([^)]*)\)/g, '$1').replace(/\s*\(.*$/, '').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim().replace(CUT, '').trim();
    if (!x || BAD.test(x) || isAdj1(x)) return; put(x);
  });
  if (out.length < 5) {                                    // мало ключів — фрази з назви
    const n = name.replace(/\([^)]*\)/g, ' ').replace(/["«»]/g, '').split(',')[0].replace(/\s+/g, ' ').trim().toLowerCase(), ws = n.split(' ');
    [n, ws.slice(0, 2).join(' '), ws.slice(0, 3).join(' '), ws.slice(1, 3).join(' ')].map((k) => k.replace(CUT, '').trim()).forEach((k) => { if (k.split(' ').length <= 6 && !BAD.test(k) && !isAdj1(k)) put(k); });
  }
  return out;
}
// ляпи автоперекладу в російських текстах одягу: «человек» (= человечек), «капитан» (= капитон), «для ребят/парней», «Мужская шапка Надя»
const cap = (to) => (m, p) => keep(to)(m, p);
const RU_FIX = [[w('человек'), cap('человечек')], [w('капитана'), cap('капитона')], [w('капитан(?=\\s+трехслой)'), cap('капитон')], [w('для ребят'), cap('для мальчиков')], [w('для парней'), cap('для мальчиков')], [/Мужская шапка(\s*(?:<[^>]+>\s*)*(?:«|&laquo;|")?Надя)/g, 'Женская шапка$1']];
const CLOTH = /^(MagBaby|Talvi|ДоРечі|LETIMO|Timi|Timi Tex|Apawwa|American Club|Clibee|ЛІО|Findik|Midirik|Selfy)$/i;
let AC = {}; try { AC = require('../_data/prom-adult-cats.json').groups || {}; } catch (e) {}
function fix(xml) {
  const st = { names: 0, keys: 0 };
  const out = xml.replace(/<offer\b[^>]*>[\s\S]*?<\/offer>/g, (o) => {
    let x = o; const toy = !/^(MagBaby|Talvi|ДоРечі|LETIMO|Timi|Timi Tex|Apawwa|American Club|Clibee|ЛІО|Findik|Midirik|Без бренду)$/i.test(tag(o, 'vendor'));
    if (CLOTH.test(tag(o, 'vendor'))) for (const t of ['name', 'keywords', 'description']) x = x.replace(new RegExp('<' + t + '>[\\s\\S]*?</' + t + '>'), (d) => sub(d, RU_FIX));
    const gid = (o.match(/group_id="(\d+)"/) || [])[1]; if (AC[gid]) x = x.replace(/<portal_category_id>\s*\d+\s*<\/portal_category_id>/, '<portal_category_id>' + AC[gid] + '</portal_category_id>');
    for (const [t, l] of [['name', 'ru'], ['name_ua', 'ua']]) { const v = tag(x, t); if (!v) continue; const n = l === 'ru' ? MIS(sub(v, TO_RU)) : toy ? v : sub(v, TO_UA); if (n !== v) { st.names++; x = x.replace(new RegExp('<' + t + '>[\\s\\S]*?</' + t + '>'), () => '<' + t + '><![CDATA[' + n + ']]></' + t + '>'); } }
    for (const [t, l, nm] of [['keywords', 'ru', 'name'], ['keywords_ua', 'ua', 'name_ua']]) {
      const v = tag(x, t); if (!v) continue; const a = v.split(/\s*,\s*/).filter(Boolean), b = keys(a, tag(x, nm), l);
      if (b.length && b.join(', ') !== a.join(', ')) { st.keys++; x = x.replace(new RegExp('<' + t + '>[\\s\\S]*?</' + t + '>'), () => '<' + t + '>' + b.join(', ').replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</' + t + '>'); }
    }
    x = x.replace(/<description>[\s\S]*?<\/description>/, (d) => d.replace(/([Мм])онишк/g, '$1анишк'));
    return x;
  });
  console.log('prom-final-clean: ' + JSON.stringify(st)); return out;
}
module.exports = { fix };
