'use strict';
// 22.12.2026 (Дмитро): на картці кожного розміру взуття — довжина устілки саме цього розміру, як на коробці (_data/shoe-insole.json).
// Prom: у назві «розмір 24 (устілка 15,3 см)» + рядок на початку опису. Окрему характеристику на Prom не додаємо: різні значення
//   в різновидах Prom перетворює на зайвий вибір (див. prom-chars-enrich.js).
// Rozetka, Kasta: рядок на початку опису; Rozetka — ще й характеристика «Довжина устілки». Стару таблицю устілок в описі замінюємо таблицею з коробок.
const fs = require('fs'), path = require('path');
const T = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '_data', 'shoe-insole.json'), 'utf8'));
const cm = (mm) => String(mm / 10).replace('.', ',');
const get = (o, t) => (o.match(new RegExp('<' + t + '>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</' + t + '>')) || [])[1] || '';
const OLD = { ua: /\s*<p>\s*<strong>\s*Довжина устілки[^<]*<\/strong>\s*<\/p>\s*<ul>[\s\S]*?<\/ul>/gi, ru: /\s*<p>\s*<strong>\s*Длина стельки[^<]*<\/strong>\s*<\/p>\s*<ul>[\s\S]*?<\/ul>/gi };
function find(o) {
  const nm = get(o, 'name_ua') || get(o, 'name'), vc = get(o, 'vendorCode').trim();
  if (!/<vendor>(?:<!\[CDATA\[)?\s*Apawwa/i.test(o)) return null;
  const model = Object.keys(T).find((k) => k[0] !== '_' && (vc.startsWith(k + '-') || nm.includes(k))); if (!model) return null;
  const size = (vc.match(/-(\d{2})$/) || nm.match(/розмір\s*(\d{2})/i) || o.match(/<param name="(?:Розмір взуття|Розмір)"[^>]*>\s*(\d{2})/) || nm.match(/\s(\d{2})(?:\s*\(\d+\))?$/) || [])[1];
  return size && T[model][size] ? { model, size, mm: T[model][size] } : { model, size, mm: 0 };
}
function fixOffer(o, mp) {
  const f = find(o); if (!f) return o;
  const rows = Object.keys(T[f.model]).sort(), L = {
    ua: ['Довжина устілки', 'розмір', 'мм', 'см', 'Довжина устілки за розмірами'], ru: ['Длина стельки', 'размер', 'мм', 'см', 'Длина стельки по размерам'] };
  const desc = (tag, lang) => { o = o.replace(new RegExp('(<' + tag + '>(?:<!\\[CDATA\\[)?)([\\s\\S]*?)((?:\\]\\]>)?</' + tag + '>)'), (m, a, d, b) => {
    if (!d.trim() || d.includes('data-insole') || d.includes(L[lang][4])) return m;
    const l = L[lang]; let x = d.replace(OLD[lang], '');
    const one = f.mm ? '<p><strong>' + l[0] + ', ' + l[1] + ' ' + f.size + ': ' + f.mm + ' ' + l[2] + ' (' + cm(f.mm) + ' ' + l[3] + ')</strong></p>' : '';
    const tab = '<p><strong>' + l[4] + ':</strong></p><ul>' + rows.map((s) => '<li>' + s + ' ' + l[1] + ' — ' + T[f.model][s] + ' ' + l[2] + ' (' + cm(T[f.model][s]) + ' ' + l[3] + ')</li>').join('') + '</ul>';
    return a + one + x + tab + b; }); };
  desc('description_ua', 'ua'); desc('description', 'ru');
  if (!f.mm) return o;
  if (mp === 'prom') for (const [tag, w, s] of [['name_ua', 'розмір', 'устілка'], ['name', 'размер', 'стелька']])
    o = o.replace(new RegExp('(<' + tag + '>(?:<!\\[CDATA\\[)?)([\\s\\S]*?)((?:\\]\\]>)?</' + tag + '>)'), (m, a, n, b) => {
      if (n.includes(s)) return m; const y = n.replace(new RegExp('(' + w + '\\s*' + f.size + ')(?!\\d)', 'i'), '$1 (' + s + ' ' + cm(f.mm) + ' см)'); return y.length <= 110 ? a + y + b : m; });
  if (mp === 'rozetka' && !/<param name="Довжина устілки"/.test(o)) o = o.replace(/\s*<\/offer>/, '\n<param name="Довжина устілки">' + cm(f.mm) + ' см</param>\n</offer>');
  return o;
}
function fix(name, xml) {
  const mp = /^prom/i.test(name) ? 'prom' : /rozetka/i.test(name) ? 'rozetka' : /kasta/i.test(name) ? 'kasta' : null; if (!mp) return xml;
  let n = 0; const out = xml.replace(/<offer\b[^>]*>[\s\S]*?<\/offer>/g, (o) => { const x = fixOffer(o, mp); if (x !== o) n++; return x; });
  console.log('shoe-insole ' + name + ': устілку вписано у ' + n + ' карток'); return out;
}
module.exports = { fix, find };
