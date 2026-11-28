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
  const res = await fetch(url, { method: opt.method || 'GET', headers: h, body: opt.body, redirect: 'manual', signal: AbortSignal.timeout(180000) });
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


  const cab = {}; let emptyRun = 0;
  for (let p = 0; p < 1000; p++) {
    const t = (await req(BASE + '/client/product/list/?avail=-1&page=' + p)).text; let added = 0;
    rows(t).forEach(r => {
      const art = strip((r.raw.match(/data-keycol="articul">([\s\S]*?)<\/td>/) || [])[1] || '');
      if (!art) return;
      const q = parseFloat(strip((r.raw.match(/itemprop="availability">([\s\S]*?)<\/div>/) || [])[1] || ''));
      const pr = parseFloat(((r.raw.match(/js-productpricereal-\d+">([\d.]+)/) || [])[1]) || 'NaN');
      const nm = strip((r.raw.match(/data-keycol="custom_imyadlyalk4">([\s\S]*?)<\/td>/) || [])[1] || '');
      const pid = (r.raw.match(/data-productid="(\d+)"/) || [])[1];
      if (!cab[art]) added++; cab[art] = { q, pr, nm, pid };
    });
    if (!added) { if (++emptyRun >= 2) break; } else emptyRun = 0;
  }
  log('кабінет: артикулів ' + Object.keys(cab).length);
  const x15 = (await req(BASE + '/media/export/15.xml')).text; const m15 = {}, id15 = {};
  (x15.match(/<offer\b[\s\S]*?<\/offer>/g) || []).forEach(o => { const id = (o.match(/<offer id="(\d+)"/) || [])[1]; const vc = ((o.match(/<vendorCode>\s*([^<]+)/) || [])[1] || '').trim(); const pr = +((o.match(/<price>\s*([\d.]+)/) || [])[1] || 0); if (vc) { m15[vc] = { id, pr }; id15[id] = vc; } });
  const { spawnSync } = require('child_process');
  const FEED = String(process.env.MB_FEED_URL || '').replace(/[\r\n\t ]/g, '');
  spawnSync('curl', ['-sS', '-L', '--compressed', '--max-time', '900', '-o', '/tmp/mb.xml', FEED]);
  const fx = fs.readFileSync('/tmp/mb.xml', 'utf8'); const mbf = {};
  fx.split('<item>').slice(1).forEach(s2 => { const id = ((s2.match(/<g:id>(?:<!\[CDATA\[)?\s*([^<\]\s]+)/) || [])[1] || ''); const pr = parseFloat(((s2.match(/<g:price>(?:<!\[CDATA\[)?\s*([\d.,]+)/) || [])[1] || '0').replace(',', '.')); const av = ((s2.match(/<g:availability>(?:<!\[CDATA\[)?\s*([^<\]]+)/) || [])[1] || '').trim(); const t = ((s2.match(/<g:title>(?:<!\[CDATA\[)?([^<\]]*)/) || [])[1] || ''); mbf[id] = { pr, av, t }; });
  const site = {}; require('zlib').gunzipSync(fs.readFileSync(path.join(__dirname, '..', 'prom.xml.gz'))).toString('utf8').replace(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, (a, at, b) => { if (!/<vendor>(?:<!\[CDATA\[)?\s*MagBaby/.test(b)) return a; const vc = ((b.match(/<vendorCode>(?:<!\[CDATA\[)?\s*([^<\]\s]+)/) || [])[1] || ''); site[vc] = { av: /available="true"/.test(at), nm: ((b.match(/<name_ua>(?:<!\[CDATA\[)?([^<\]]*)/) || [])[1] || '') }; return a; });
  log('15.xml: ' + Object.keys(m15).length + ', MB_FEED: ' + Object.keys(mbf).length + ', сайт (prom.xml MagBaby): ' + Object.keys(site).length);
  // 1) 15.xml offer id == MB_FEED g:id ?
  let a = 0; Object.keys(id15).forEach(id => { if (mbf[id]) a++; }); log('15.xml offer id є у MB_FEED g:id: ' + a);
  // 2) сайт vendorCode -> через 15.xml -> кабінет
  let s1 = 0, s2 = 0, s3 = 0; const ratioMB = {}, ratio15 = {}; const ex = [];
  Object.keys(site).forEach(vc => {
    if (mbf[vc]) s3++;
    const ca = id15[vc]; if (!ca) return; s1++;
    const c = cab[ca]; if (!c) return; s2++;
    if (mbf[vc] && mbf[vc].pr) { const r = Math.round(c.pr / mbf[vc].pr * 100); ratioMB[r] = (ratioMB[r] || 0) + 1; if (ex.length < 25) ex.push(vc + '→' + ca + ' каб ' + c.pr + ' q' + c.q + ' / MBfeed ' + mbf[vc].pr + ' ' + mbf[vc].av + ' / 15xml ' + m15[ca].pr + ' | ' + c.nm.slice(0, 45)); }
  });
  log('сайт vendorCode: у MB_FEED ' + s3 + '; є у 15.xml як offer id ' + s1 + '; далі є в кабінеті ' + s2);
  log('каб/MB_FEED %: ' + Object.keys(ratioMB).sort((p, q) => ratioMB[q] - ratioMB[p]).slice(0, 15).map(k => k + '%×' + ratioMB[k]).join(', '));
  log('приклади:\n  ' + ex.join('\n  '));
  // 3) кабінет без відповідника на сайті
  const siteCab = {}; Object.keys(site).forEach(vc => { if (id15[vc]) siteCab[id15[vc]] = vc; });
  const noSite = Object.keys(cab).filter(k => !siteCab[k]);
  log('кабінет без відповідника на сайті: ' + noSite.length + ' (у наявності ' + noSite.filter(k => cab[k].q > 0).length + '); приклади: ' + noSite.slice(0, 10).map(k => k + ' ' + cab[k].nm.slice(0, 30) + ' q' + cab[k].q + ' в15xml:' + (m15[k] ? 'так' : 'ні')).join(' | '));
  // 4) сайт без відповідника в кабінеті
  const noCab = Object.keys(site).filter(vc => !(id15[vc] && cab[id15[vc]]));
  log('сайт без відповідника в кабінеті: ' + noCab.length + ' (на сайті в наявності ' + noCab.filter(v => site[v].av).length + '); приклади: ' + noCab.slice(0, 10).map(v => v + ' ' + site[v].nm.slice(0, 35) + (mbf[v] ? ' [MBfeed ' + mbf[v].av + ']' : ' [нема в MBfeed]')).join(' | '));
  // 5) наявність кабінет vs MB_FEED
  let agree = 0, cabYesMbNo = 0, cabNoMbYes = 0;
  Object.keys(siteCab).forEach(ca => { const vc = siteCab[ca]; const c = cab[ca]; const m = mbf[vc]; if (!c || !m) return; const cy = c.q > 0, my = /^in stock|preorder/.test(m.av); if (cy === my) agree++; else if (cy) cabYesMbNo++; else cabNoMbYes++; });
  log('наявність кабінет vs MB_FEED: збіг ' + agree + ', кабінет є/фід нема ' + cabYesMbNo + ', кабінет нема/фід є ' + cabNoMbYes);
  done();
})().catch(e => { log('помилка ' + e.stack); done(); });
