#!/usr/bin/env node
/** 29.11.2026 — діагностика 2: повний прохід по кабінету клієнта box.magbaby.ua (лише читання, лише GET після входу).
 *  Рахує товари/кількість, звіряє ціну кабінету з публічними цінами MagBaby (15.xml, 2.xml). Результат: _diag/mb-diag2.txt */
'use strict';
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, '..', '_diag', 'mb-diag2.txt');
const LOGIN = String(process.env.MAGBABY_LOGIN || '').trim(), PASS = String(process.env.MAGBABY_PASSWORD || '').trim();
const BASE = 'https://box.magbaby.ua';
const L = []; const red = s => { s = String(s); [LOGIN, PASS].filter(x => x && x.length > 2).forEach(x => { s = s.split(x).join('***'); }); return s; };
const log = (...a) => { const l = red(a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')); L.push(l); console.log(l); };
const jar = {};
async function req(url, opt = {}, hops = 0) {
  const h = Object.assign({ 'User-Agent': 'Mozilla/5.0 Chrome/124', 'Accept-Language': 'uk' }, opt.headers || {});
  if (Object.keys(jar).length) h.Cookie = Object.keys(jar).map(k => k + '=' + jar[k]).join('; ');
  const res = await fetch(url, { method: opt.method || 'GET', headers: h, body: opt.body, redirect: 'manual', signal: AbortSignal.timeout(120000) });
  (res.headers.getSetCookie ? res.headers.getSetCookie() : []).forEach(c => { const m = c.match(/^([^=;\s]+)=([^;]*)/); if (m) jar[m[1]] = m[2]; });
  if (res.status >= 300 && res.status < 400 && res.headers.get('location') && hops < 8) return req(new URL(res.headers.get('location'), url).href, {}, hops + 1);
  return { status: res.status, text: await res.text() };
}
const strip = s => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
function rows(html) {
  const tb = (html.match(/<table\b[\s\S]*?<\/table>/i) || [''])[0];
  return (tb.match(/<tr\b[\s\S]*?<\/tr>/gi) || []).slice(1).map(tr => ({ raw: tr, cells: (tr.match(/<td\b[\s\S]*?<\/td>/gi) || []) }));
}
function done() { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, L.join('\n') + '\n'); }
(async () => {
  log('Діагностика 2 ' + new Date().toISOString());
  await req(BASE + '/client/product/list/');
  const lg = await req(BASE + '/client/product/list/', { method: 'POST', body: new URLSearchParams({ login: LOGIN, password: PASS, ok: '1' }).toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: BASE + '/client/product/list/' } });
  if (/type=["']password["']/i.test(lg.text) && !/Выход/.test(lg.text)) { log('вхід не вдався'); return done(); }
  log('вхід OK');
  const p0 = (await req(BASE + '/client/product/list/')).text;
  const r0 = rows(p0);
  log('рядків на стор. 0: ' + r0.length);
  r0.slice(0, 4).forEach((r, i) => log('\n--- сирий рядок ' + i + ' ---\n' + r.raw.replace(/\s+/g, ' ').slice(0, 3000)));
  const pg = {}; (p0.match(/[?&]page=(\d+)/g) || []).forEach(x => { pg[+x.replace(/\D/g, '')] = 1; });
  log('\nпосилання сторінок: ' + Object.keys(pg).join(',') + '; блок пагінації: ' + strip((p0.match(/<[^>]+class=["'][^"']*pag[^"']*["'][\s\S]{0,1500}/i) || [''])[0]).slice(0, 400));
  log('avail radios: ' + (p0.match(/<input[^>]*name=["']avail["'][^>]*>/gi) || []).join(' '));
  for (const q of ['onpage=500', 'perpage=500', 'limit=500', 'pagesize=500', 'count=500']) {
    const t = (await req(BASE + '/client/product/list/?' + q)).text; log('?' + q + ' → рядків ' + rows(t).length);
  }
  const items = {}; let models = 0, pages = 0, emptyRun = 0; const t0 = Date.now();
  for (let p = 0; p < 1000; p++) {
    const t = (await req(BASE + '/client/product/list/?page=' + p)).text;
    const rs = rows(t); pages++;
    let added = 0;
    rs.forEach(r => {
      const c = r.cells.map(strip);
      if (c.length < 5) return;
      const art = c[0]; const price = parseFloat((c[3] || '').replace(/[^\d.]/g, '')); const qty = parseFloat((c[4] || '').replace(/[^\d.\-]/g, ''));
      if (!art) { models++; return; }
      if (!items[art]) added++;
      items[art] = { n: c[2], p: price, q: qty };
    });
    if (!added) { if (++emptyRun >= 2) break; } else emptyRun = 0;
  }
  const arts = Object.keys(items);
  log('\nсторінок: ' + pages + ', артикулів: ' + arts.length + ', рядків-моделей: ' + models + ', час ' + Math.round((Date.now() - t0) / 1000) + ' с');
  const q = arts.map(a => items[a].q);
  log('кількість >0: ' + q.filter(x => x > 0).length + ', =0: ' + q.filter(x => x === 0).length + ', <0: ' + q.filter(x => x < 0).length + ', NaN: ' + q.filter(x => isNaN(x)).length);
  log('приклади: ' + arts.slice(0, 15).map(a => a + '=' + items[a].p + '/' + items[a].q).join(' '));
  for (const f of ['15', '2']) {
    const x = (await req(BASE + '/media/export/' + f + '.xml')).text; const pub = {};
    (x.match(/<offer\b[\s\S]*?<\/offer>/g) || []).forEach(o => { const vc = (o.match(/<vendorCode>\s*([^<]+)/) || [])[1]; const pr = (o.match(/<price>\s*([\d.]+)/) || [])[1]; if (vc && pr) pub[vc.trim()] = +pr; });
    let m = 0, eq = 0; const ratio = {}; const ex = [];
    arts.forEach(a => { if (!pub[a]) return; m++; const r = Math.round(items[a].p / pub[a] * 100); ratio[r] = (ratio[r] || 0) + 1; if (r === 100) eq++; else if (ex.length < 20) ex.push(a + ' каб ' + items[a].p + ' / публ ' + pub[a] + ' ' + items[a].n.slice(0, 40)); });
    log('\n' + f + '.xml: збіг артикулів ' + m + ' з ' + Object.keys(pub).length + '; ціна кабінету = публічній: ' + eq);
    log('  розподіл каб/публ %: ' + Object.keys(ratio).sort((a, b) => ratio[b] - ratio[a]).slice(0, 15).map(k => k + '%×' + ratio[k]).join(', '));
    log('  розбіжності (приклади): ' + ex.join(' | '));
  }
  done();
})().catch(e => { log('помилка ' + e.stack); done(); });
