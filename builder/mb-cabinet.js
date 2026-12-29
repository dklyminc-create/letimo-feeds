#!/usr/bin/env node
/**
 * 29.11.2026 (рішення Дмитра 28.11): MagBaby на маркетплейсах — РРЦ і наявність за кількістю.
 *
 * Джерела:
 *  • кількість — кабінет клієнта box.magbaby.ua/client/product/list/ (секрети MAGBABY_LOGIN / MAGBABY_PASSWORD),
 *    фільтр «Все продукты», колонка «Наличие» = кількість на складі MagBaby;
 *  • РРЦ — MB_FEED_URL (Google Merchant фід magbaby.com.ua, g:price), запасне — публічний 15.xml (той самий прайс).
 *    Ціна в кабінеті — ЗАКУПІВЕЛЬНА (≈ 64% РРЦ), тому як РРЦ її не беремо.
 *  • зіставлення: артикул сайту LETIMO (vendorCode = ID товару MagBaby на Prom) = offer id у 15.xml,
 *    а <vendorCode> у 15.xml = артикул кабінету.
 *
 * Результат: _data/mb-stock.json { v: 2, t, stats, items: { "<артикул сайту>": [РРЦ, кількість, закупка з кабінету] } } — його читає builder/run.js.
 * Товар, якого немає в кабінеті, = 0 шт (правило 15.11.2026: чого немає в постачальника — того немає в наявності).
 *
 * Запобіжник: якщо товарів з РРЦ менше MB_MIN_ITEMS, або в кабінеті менше MB_MIN_CAB артикулів,
 * або з наявності за раз знімається більше MB_MAX_OFF — дані НЕ оновлюються (лишається попередній mb-stock.json),
 * пишеться _data/mb-alert.txt, а workflow наприкінці падає (GitHub надсилає лист) — фіди при цьому збираються на попередніх даних.
 *
 * Якщо mb-stock.json свіжіший за MB_REUSE_MIN хвилин — кабінет не перечитуємо (Епіцентр і Prom/Kasta/Rozetka запускаються впереміш).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DRY = process.env.MB_DRY === '1'; // пробний прогін: пише в _diag/, живі дані не чіпає
const OUT = path.join(ROOT, DRY ? '_diag' : '_data', 'mb-stock.json');
const ALERT = path.join(ROOT, DRY ? '_diag' : '_data', 'mb-alert.txt');
const BASE = 'https://box.magbaby.ua';
const MB_MIN_ITEMS = 6000;   // товарів MagBaby з РРЦ (зараз ≈ 6 800)
const MB_MIN_CAB = 5000;     // артикулів у кабінеті (зараз ≈ 5 700; 6 000 там фізично немає)
const MB_MAX_OFF = 600;      // знятих з наявності за один запуск
const MB_REUSE_MIN = Number(process.env.MB_REUSE_MIN || 20);

const LOGIN = String(process.env.MAGBABY_LOGIN || '').trim();
const PASS = String(process.env.MAGBABY_PASSWORD || '').trim();
const FEED = String(process.env.MB_FEED_URL || '').replace(/[\r\n\t ]/g, '');
const red = (s) => { s = String(s); [LOGIN, PASS].filter(x => x && x.length > 2).forEach(x => { s = s.split(x).join('***'); }); return s; };
const log = (...a) => console.log(red(a.join(' ')));

function output(k, v) { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, k + '=' + v + '\n'); }
function alert(msg) {
  const t = new Date().toISOString();
  fs.mkdirSync(path.dirname(ALERT), { recursive: true });
  fs.writeFileSync(ALERT, t + ' ' + msg + '\nДані MagBaby НЕ оновлено — фіди зібрано на попередніх (' + (prev ? prev.t : 'їх немає') + ').\n');
  console.log('::error title=MagBaby не оновлено::' + red(msg));
  output('alert', '1');
}

let prev = null;
try { prev = JSON.parse(fs.readFileSync(DRY ? path.join(ROOT, '_data', 'mb-stock.json') : OUT, 'utf8')); } catch (e) {}

/* ---------- HTTP з куками ---------- */
const jar = {};
async function req(url, opt = {}, hops = 0) {
  const h = Object.assign({ 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'uk' }, opt.headers || {});
  if (Object.keys(jar).length) h.Cookie = Object.keys(jar).map(k => k + '=' + jar[k]).join('; ');
  const res = await fetch(url, { method: opt.method || 'GET', headers: h, body: opt.body, redirect: 'manual', signal: AbortSignal.timeout(180000) });
  (typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []).forEach(c => { const m = c.match(/^([^=;\s]+)=([^;]*)/); if (m) jar[m[1]] = m[2]; });
  if (res.status >= 300 && res.status < 400 && res.headers.get('location') && hops < 8) return req(new URL(res.headers.get('location'), url).href, {}, hops + 1);
  return { status: res.status, text: await res.text() };
}
async function reqRetry(url, opt) {
  let e1;
  for (let a = 0; a < 3; a++) {
    try { const r = await req(url, opt); if (r.status === 200) return r; e1 = new Error('HTTP ' + r.status); }
    catch (e) { e1 = e; }
    await new Promise(r => setTimeout(r, 3000 * (a + 1)));
  }
  throw e1;
}
const strip = (s) => String(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const isLogin = (h) => /name=["']password["']/i.test(h) && !/Выход|Вихід/.test(h);

async function login() {
  await reqRetry(BASE + '/client/product/list/');
  const r = await reqRetry(BASE + '/client/product/list/', {
    method: 'POST', body: new URLSearchParams({ login: LOGIN, password: PASS, ok: '1' }).toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: BASE + '/client/product/list/', Origin: BASE },
  });
  if (isLogin(r.text)) throw new Error('вхід у кабінет box.magbaby.ua не вдався (перевірте секрети MAGBABY_LOGIN / MAGBABY_PASSWORD)');
}

/* ---------- кабінет: артикул → кількість ---------- */
async function readCabinet() {
  await login();
  const cab = {}, cabPr = {}; let empty = 0, pages = 0, relogin = 0, reread = 0, gaps = 0;
  for (let p = 0; p < 400; p++) {
    let t = (await reqRetry(BASE + '/client/product/list/?avail=-1&page=' + p)).text;
    if (isLogin(t)) { if (++relogin > 2) throw new Error('кабінет розлогінює під час читання'); await login(); p--; continue; }
    // 29.12.2026: кабінет час від часу віддає порожню сторінку посеред списку (38 товарів «зникали» на годину) — перечитуємо, перш ніж вірити
    const fresh = (h) => [...((h.match(/<table\b[\s\S]*?<\/table>/i) || [''])[0]).matchAll(/data-keycol="articul">([\s\S]*?)<\/td>/g)].some((m) => { const x = strip(m[1]); return x && !(x in cab); });
    if (!empty) for (let a = 1; a <= 3 && !fresh(t); a++) {
      await new Promise((r) => setTimeout(r, 4000 * a));
      const t2 = (await reqRetry(BASE + '/client/product/list/?avail=-1&page=' + p)).text;
      if (!isLogin(t2)) t = t2;
      if (fresh(t)) { reread++; log('MagBaby: сторінка ' + p + ' спершу порожня, прочитана з повтору ' + a); }
    }
    pages++;
    const tb = (t.match(/<table\b[\s\S]*?<\/table>/i) || [''])[0];
    let added = 0;
    (tb.match(/<tr\b[\s\S]*?<\/tr>/gi) || []).forEach(tr => {
      const art = strip((tr.match(/data-keycol="articul">([\s\S]*?)<\/td>/) || [])[1] || '');
      if (!art) return; // рядок-модель без артикула
      const q = parseFloat(strip((tr.match(/itemprop="availability">([\s\S]*?)<\/div>/) || [])[1] || ''));
      const pr = parseFloat((tr.match(/js-productpricereal-\d+">([\d.]+)/) || [])[1] || '0');
      if (!(art in cab)) added++;
      cab[art] = isNaN(q) ? 0 : Math.max(0, Math.floor(q));
      if (pr > 0) cabPr[art] = pr;
    });
    if (!added) { if (++empty >= 2) break; } else { if (empty) gaps++; empty = 0; } // порожня сторінка посеред списку = пропуск
  }
  return { cab, cabPr, pages, reread, gaps };
}

/* ---------- РРЦ ---------- */
async function read15() {
  const t = (await reqRetry(BASE + '/media/export/15.xml')).text;
  const m = {};
  (t.match(/<offer\b[\s\S]*?<\/offer>/g) || []).forEach(o => {
    const id = (o.match(/<offer\b[^>]*\bid="(\d+)"/) || [])[1];
    const art = ((o.match(/<vendorCode>(?:<!\[CDATA\[)?\s*([^<\]]+)/) || [])[1] || '').trim();
    const pr = parseFloat((o.match(/<price>\s*([\d.]+)/) || [])[1] || '0');
    if (id) m[id] = { art, pr };
  });
  return m;
}
function readFeed() {
  if (!FEED) return { m: {}, err: 'секрет MB_FEED_URL порожній' };
  const f = path.join(require('os').tmpdir(), 'mb-feed-' + process.pid + '.xml');
  let r;
  for (let a = 0; a < 2; a++) {
    r = spawnSync('curl', ['-sS', '-L', '--compressed', '--max-time', '900', '-o', f, '-w', '%{http_code}', FEED], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim() === '200') break;
  }
  if (r.status !== 0 || r.stdout.trim() !== '200') return { m: {}, err: 'MB_FEED_URL: ' + (r.stdout || '') + ' ' + (r.stderr || '').trim().slice(0, 200) };
  const m = {};
  fs.readFileSync(f, 'utf8').split('<item>').slice(1).forEach(s => {
    const id = (s.match(/<g:id>(?:<!\[CDATA\[)?\s*([^<\]\s]+)/) || [])[1];
    const pr = parseFloat(((s.match(/<g:price>(?:<!\[CDATA\[)?\s*([\d.,]+)/) || [])[1] || '0').replace(',', '.'));
    if (id) m[id] = pr;
  });
  try { fs.unlinkSync(f); } catch (e) {}
  return { m };
}

/* ---------- що зараз у наявності (база для запобіжника) ---------- */
function baselineOn() {
  if (prev && prev.items) { const s = {}; Object.keys(prev.items).forEach(k => { if (prev.items[k][1] > 0) s[k] = 1; }); return { s, from: 'попередній mb-stock.json ' + prev.t }; }
  // перший запуск — що зараз опубліковано на Prom
  const s = {};
  try {
    zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'prom.xml.gz'))).toString('utf8').replace(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, (a, at, b) => {
      if (/available="true"/.test(at) && /<vendor>(?:<!\[CDATA\[)?\s*MagBaby/i.test(b)) { const vc = (b.match(/<vendorCode>(?:<!\[CDATA\[)?\s*(\d{5,12})/) || [])[1]; if (vc) s[vc] = 1; }
      return a;
    });
  } catch (e) { log('prom.xml.gz: ' + e.message); }
  return { s, from: 'опублікований prom.xml.gz' };
}

(async () => {
  if (prev && prev.v === 2 && prev.t && Date.now() - Date.parse(prev.t) < MB_REUSE_MIN * 60000) {
    log('MagBaby: mb-stock.json свіжий (' + prev.t + ') — кабінет не перечитую');
    return;
  }
  if (!LOGIN || !PASS) { alert('немає секретів MAGBABY_LOGIN / MAGBABY_PASSWORD'); return; }
  const t0 = Date.now();
  let cabR, off15;
  try { [cabR, off15] = await Promise.all([readCabinet(), read15()]); }
  catch (e) { alert('кабінет / 15.xml: ' + e.message); return; }
  const feed = readFeed();
  if (feed.err) log('MagBaby: ' + feed.err + ' — РРЦ лише з 15.xml');
  const cab = cabR.cab;

  let COST_SEED = {}; try { COST_SEED = JSON.parse(fs.readFileSync(path.join(ROOT, '_data', 'mb-cost-seed.json'), 'utf8')); } catch (e) {}
  let held = 0; const miss = {}; const items = {}; let mapped = 0, inStock = 0, rrpFeed = 0, rrp15 = 0;
  const ids = {}; Object.keys(off15).forEach(k => { ids[k] = 1; }); Object.keys(feed.m).forEach(k => { ids[k] = 1; });
  Object.keys(ids).forEach(id => {
    const o = off15[id];
    let rrp = feed.m[id] > 0 ? feed.m[id] : 0;
    if (rrp) rrpFeed++; else if (o && o.pr > 0) { rrp = o.pr; rrp15++; }
    const q = o && o.art && (o.art in cab) ? cab[o.art] : 0;
    if (o && o.art && (o.art in cab)) mapped++;
    if (q > 0) inStock++;
    // 29.12.2026 (Дмитро): закупку пам'ятаємо й тоді, коли залишок 0; якщо сторінку кабінету так і не прочитали — лишаємо попередній залишок
    const was = (prev && prev.items && prev.items[id]) || null, inCab = !!(o && o.art && (o.art in cab));
    const buy = o && o.art && cabR.cabPr[o.art] > 0 ? cabR.cabPr[o.art] : (was && Number(was[2]) > 0 ? Number(was[2]) : (Number(COST_SEED[id]) || 0));
    // 29.12.2026: ~44 артикули щогодини зникають із кабінету зовсім (не «0», а немає рядка) і повертаються з тим самим залишком —
    // тримаємо попередню кількість до 3 годин; рядок із 0 обнуляється одразу
    const since = !inCab && was && was[1] > 0 ? ((prev.miss || {})[id] || new Date().toISOString()) : null;
    const hold = !!since && Date.now() - Date.parse(since) < 3 * 3600000; if (hold) { held++; miss[id] = since; }
    if (rrp > 0) items[id] = [Math.round(rrp * 100) / 100, hold ? was[1] : q, buy];
  });
  const nItems = Object.keys(items).length, nCab = Object.keys(cab).length;
  const base = baselineOn();
  const offList = Object.keys(base.s).filter(k => !(items[k] && items[k][1] > 0));
  const stats = { items: nItems, cabinet: nCab, cabinetPages: cabR.pages, reread: cabR.reread, gaps: cabR.gaps, held, mapped, inStock, rrpFromFeed: rrpFeed, rrpFrom15: rrp15, feedErr: feed.err || '', off: offList.length, baseline: base.from, sec: Math.round((Date.now() - t0) / 1000) };
  log('MagBaby: ' + JSON.stringify(stats));
  log('MagBaby: знімається з наявності ' + offList.length + ' (приклади: ' + offList.slice(0, 15).join(', ') + ')');

  if (nItems < MB_MIN_ITEMS) return alert('товарів MagBaby з РРЦ лише ' + nItems + ' (менше ' + MB_MIN_ITEMS + ')' + (feed.err ? '; ' + feed.err : ''));
  if (nCab < MB_MIN_CAB) return alert('у кабінеті прочитано лише ' + nCab + ' артикулів (менше ' + MB_MIN_CAB + ')');
  if (offList.length > MB_MAX_OFF) return alert('за раз знялося б з наявності ' + offList.length + ' товарів MagBaby (більше ' + MB_MAX_OFF + ')');

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ v: 2, t: new Date().toISOString(), stats, miss, items }));
  try { fs.unlinkSync(ALERT); } catch (e) {}
  output('alert', '0');
  log('MagBaby: mb-stock.json оновлено — ' + nItems + ' товарів, у наявності ' + inStock);
})().catch(e => { alert('збій: ' + e.message); });
