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

  const exp = {}; (p0.match(/[^\n]{0,120}(export|експорт|экспорт|xls|csv)[^\n]{0,160}/gi) || []).forEach(x => { exp[x.replace(/\s+/g, ' ').trim().slice(0, 260)] = 1; });
  log('згадки export/xls у сторінці: ' + Object.keys(exp).slice(0, 25).join('\n   '));
  for (const av of ['-1', '0', '1']) {
    const items = {}; let pages = 0, emptyRun = 0; const vals = {}; const t0 = Date.now();
    for (let p = 0; p < 1000; p++) {
      const t = (await req(BASE + '/client/product/list/?avail=' + av + '&page=' + p)).text;
      pages++; let added = 0;
      rows(t).forEach(r => {
        const art = strip((r.raw.match(/data-keycol="articul">([\s\S]*?)<\/td>/) || [])[1] || '');
        const a = strip((r.raw.match(/itemprop="availability">([\s\S]*?)<\/div>/) || [])[1] || '');
        const pr = parseFloat(((r.raw.match(/js-productpricereal-\d+">([\d.]+)/) || [])[1]) || 'NaN');
        vals[a] = (vals[a] || 0) + 1;
        if (!art) return; if (!items[art]) added++; items[art] = { a, pr };
      });
      if (!added) { if (++emptyRun >= 2) break; } else emptyRun = 0;
    }
    const arts = Object.keys(items);
    log('\navail=' + av + ': сторінок ' + pages + ', артикулів ' + arts.length + ', з ціною ' + arts.filter(k => items[k].pr > 0).length + ', значення «Наличие»: ' + JSON.stringify(Object.keys(vals).sort((x, y) => vals[y] - vals[x]).slice(0, 15).reduce((o, k) => (o[k] = vals[k], o), {})) + ', ' + Math.round((Date.now() - t0) / 1000) + ' с');
  }
  // MB_FEED_URL через curl, як у збирачі
  const FEED = String(process.env.MB_FEED_URL || '').replace(/[\r\n\t ]/g, '');
  if (FEED) {
    const { spawnSync } = require('child_process'); const t0 = Date.now();
    const r = spawnSync('curl', ['-sS', '-L', '--compressed', '--max-time', '900', '-o', '/tmp/mb.xml', '-w', '%{http_code} %{size_download}', FEED], { encoding: 'utf8' });
    log('\nMB_FEED_URL (curl): ' + r.stdout + ' за ' + Math.round((Date.now() - t0) / 1000) + ' с ' + (r.stderr || '').trim().slice(0, 200));
    try {
      const x = fs.readFileSync('/tmp/mb.xml', 'utf8'); const it = x.split('<item>').slice(1);
      const av = {}; let pr = 0; const tags = {};
      it.forEach(s => { const a = ((s.match(/<g:availability>(?:<!\[CDATA\[)?\s*([^<\]]+)/) || [])[1] || '').trim(); av[a] = (av[a] || 0) + 1; if (/<g:price>/.test(s)) pr++; });
      (it[0] || '').replace(/<([a-zA-Z_:]+)[\s>]/g, (m, t) => { tags[t] = 1; return m; });
      log('  товарів ' + it.length + ', з g:price ' + pr + ', g:availability ' + JSON.stringify(av) + '\n  теги: ' + Object.keys(tags).join(','));
      log('  приклад: ' + (it[0] || '').replace(/<g:description>[\s\S]*?<\/g:description>/, '').replace(/\s+/g, ' ').slice(0, 1500));
      const qn = (x.match(/<g:quantity>|<quantity>|stock_quantity/g) || []).length; log('  теги кількості: ' + qn);
    } catch (e) { log('  ' + e.message); }
  }
  done();
})().catch(e => { log('помилка ' + e.stack); done(); });
