'use strict';
// 22.12.2026 (Дмитро: «звіряй Talvi з їхнім сайтом»): поля «Вік», «Стать» та опис з відкритих сторінок talvi-ukraine.com → _data/talvi-age.json.
// Адреси беремо з таблиці залишків Talvi. Одна сторінка на ~1 с; уже прочитані за останні 30 днів не перечитуємо. Далі дані бере builder/talvi-audience.js.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, '_data', 'talvi-age.json');
const SHEET = path.join(ROOT, '_data', 'sheets', '1ZAh8By5KHTX_YDADrLq9kYtFds8yiW_1GLaPp1TAT3I.json');
const LIMIT = +(process.env.LIMIT || 0), MAX = 25 * 60e3, T0 = Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const txt = (h) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<\/(?:li|p|tr|td|th|div|dt|dd|h\d|span)>|<br[^>]*>/gi, ' | ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&#0?39;|&rsquo;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&[lr]aquo;/g, '"').replace(/\s+/g, ' ').replace(/(?:\s*\|\s*)+/g, ' | ');
(async () => {
  let db = { models: {} }; try { db = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) {}
  const pages = {}; // адреса → код моделі (TALVI-03498)
  JSON.parse(fs.readFileSync(SHEET, 'utf8'))['Talvi_залишки'].slice(1).forEach((r) => { const u = String(r[11] || ''); const k = String(r[0]).replace(/-\d+$/, ''); if (/^https:\/\/talvi-ukraine\.com\//.test(u)) { (pages[u] = pages[u] || { n: r[3], k: new Set() }).k.add(k); } });
  let todo = Object.keys(pages).filter((u) => !(db.models[u] && db.models[u].ok && Date.now() - db.models[u].t < 30 * 864e5));
  if (LIMIT) todo = todo.slice(0, LIMIT);
  let ok = 0, bad = 0, row = 0;
  for (const u of todo) {
    if (Date.now() - T0 > MAX || row >= 8) break;
    try {
      const r = await fetch(u, { headers: { 'User-Agent': 'LETIMO-feeds/1.0 (letimo.com.ua, dropship partner)' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const t = txt(await r.text());
      const cut = (re, n) => { const m = t.match(re); return m ? t.slice(m.index, m.index + n) : ''; };
      db.models[u] = { ok: 1, t: Date.now(), n: pages[u].n, k: [...pages[u].k], age: cut(/\|\s*Вік\s*:?\s*\|/, 160), sex: cut(/\|\s*Стать\s*:?\s*\|/, 160), fit: (t.match(/[^|]{0,120}(?:доросл|підліт|рочк|років|роки|місяц|\d\s*міс|матус)[^|]{0,160}/gi) || []).slice(0, 8), len: t.length };
      if (!db.sample) db.sample = t.slice(0, 9000);
      ok++; row = 0;
    } catch (e) { bad++; row++; db.models[u] = Object.assign(db.models[u] || {}, { err: String(e.message).slice(0, 80) }); await sleep(4000); }
    await sleep(900);
  }
  db.at = new Date().toISOString();
  fs.writeFileSync(OUT, JSON.stringify(db));
  console.log('talvi-age: сторінок ' + Object.keys(pages).length + ', прочитано ' + ok + ', помилок ' + bad + (row >= 8 ? ' — зупинено: сайт не відповідає' : ''));
})();
