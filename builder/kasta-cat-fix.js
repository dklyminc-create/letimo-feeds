'use strict';
// 29.12.2026 (Дмитро): дорослі шапки Talvi на Kasta стоять у дитячих. Переставляємо у власну категорію файлу лише позиції з _data/kasta-cat-fix.json.
// Категорію опублікованої картки Kasta не міняє — діє для карток, які завантажуються заново після видалення.
const fs = require('fs'), path = require('path');
function fix(name, xml) {
  if (!/^kasta/i.test(name)) return xml;
  const c = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '_data', 'kasta-cat-fix.json'), 'utf8')), used = new Set(); let n = 0;
  xml = xml.replace(/<offer id="([^"]+)"[\s\S]*?<\/offer>/g, (o, id) => { const t = c.map[id]; if (!t || !c.cats[t]) return o; used.add(t); n++; return o.replace(/<categoryId>\d+<\/categoryId>/, '<categoryId>' + t + '</categoryId>'); });
  const add = [...used].filter((t) => !xml.includes('<category id="' + t + '"')).map((t) => '<category id="' + t + '" parentId="' + c.cats[t][0] + '">' + c.cats[t][1] + '</category>\n').join('');
  // 29.12.2026: виправлення помилок звіту Kasta — розміри і пропуск відхилених (див. пояснення в json)
  let z = 0, k = 0; const sk = new Set(c.skip || []), sv = new Set((c.skipVendor || []).map((v) => v.toLowerCase()));
  xml = xml.replace(/<offer id="([^"]+)"[\s\S]*?<\/offer>\s*/g, (o, id) => {
    const v = ((o.match(/<vendor>(?:<!\[CDATA\[)?\s*([^<\]]*)/) || [])[1] || "").trim().toLowerCase();
    if (sk.has(id) || sv.has(v)) { k++; return ""; }
    const ar = (c.art || {})[id]; if (ar) o = o.replace(/<article>[^<]*<\/article>/, "<article>" + ar + "</article>");
    const n = (c.size || {})[id]; if (!n) return o; z++; return o.replace(/(<param name="Розмір"[^>]*>)[^<]*(<\/param>)/, (a, b, e) => b + n + e);
  });
  console.log("kasta-cat-fix: розмірів " + z + ", пропущено " + k);
  if (add) xml = xml.replace('</categories>', () => add + '</categories>');
  console.log('kasta-cat-fix: переставлено ' + n); return xml;
}
module.exports = { fix };
