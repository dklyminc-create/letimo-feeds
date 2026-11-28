#!/usr/bin/env node
/**
 * 29.11.2026 — діагностика MagBaby (лише читання, нічого не змінює):
 *  1) що зараз дає MB_FEED_URL (кількість товарів, теги, наявність, ціни);
 *  2) публічний 15.xml (вивантаження для Prom) — чи є кількість;
 *  3) кабінет box.magbaby.ua: вхід за секретами MAGBABY_LOGIN / MAGBABY_PASSWORD, карта посилань,
 *     пошук сторінок/файлів з цінами (РРЦ) і залишками.
 * Результат: _diag/mb-diag.txt (логін і пароль у файл не потрапляють — маскуються).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', '_diag', 'mb-diag.txt');
const LOGIN = String(process.env.MAGBABY_LOGIN || '').trim();
const PASS = String(process.env.MAGBABY_PASSWORD || '').trim();
const FEED = String(process.env.MB_FEED_URL || '').replace(/[\r\n\t ]/g, '');
const BASE = 'https://box.magbaby.ua';
const lines = [];
const redact = (s) => { s = String(s); [LOGIN, PASS].filter(x => x && x.length >= 3).forEach(x => { s = s.split(x).join('***'); s = s.split(encodeURIComponent(x)).join('***'); }); return s; };
const log = (...a) => { const l = redact(a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')); lines.push(l); console.log(l); };
const save = () => { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, lines.join('\n') + '\n'); };
const maskUrl = (u) => { try { const x = new URL(u); return x.origin + x.pathname + (x.search ? ' ?' + [...x.searchParams.keys()].map(k => k + '=' + (/(key|token|hash|pass|secret|sig)/i.test(k) ? '…' : x.searchParams.get(k))).join('&') : ''); } catch (e) { return '(не URL)'; } };

/* ---------- HTTP з куками ---------- */
const jar = {};
function cookieHdr() { return Object.keys(jar).map(k => k + '=' + jar[k]).join('; '); }
function takeCookies(res) {
  const sc = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  sc.forEach(c => { const m = c.match(/^([^=;\s]+)=([^;]*)/); if (m) jar[m[1]] = m[2]; });
}
async function req(url, opt = {}, hops = 0) {
  const h = Object.assign({ 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'uk,ru;q=0.8' }, opt.headers || {});
  if (Object.keys(jar).length) h.Cookie = cookieHdr();
  const res = await fetch(url, { method: opt.method || 'GET', headers: h, body: opt.body, redirect: 'manual', signal: AbortSignal.timeout(opt.timeout || 120000) });
  takeCookies(res);
  if (res.status >= 300 && res.status < 400 && res.headers.get('location') && hops < 8) {
    const next = new URL(res.headers.get('location'), url).href;
    return req(next, { headers: opt.headers }, hops + 1);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { url, status: res.status, type: res.headers.get('content-type') || '', disp: res.headers.get('content-disposition') || '', buf, text: () => buf.toString('utf8') };
}

/* ---------- 1) фід XML ---------- */
function feedStats(name, t) {
  const items = t.split(/<item>|<offer\b/).length - 1;
  log('  розмір', (t.length / 1048576).toFixed(1) + ' МБ; товарів (item/offer):', items);
  const first = (t.match(/<item>[\s\S]*?<\/item>/) || t.match(/<offer\b[\s\S]*?<\/offer>/) || [''])[0];
  const tags = {}; (first.match(/<([a-zA-Z_:]+)[\s>]/g) || []).forEach(x => { tags[x.slice(1, -1)] = 1; });
  log('  теги першого товару:', Object.keys(tags).join(', '));
  const av = {}; (t.match(/<g:availability>(?:<!\[CDATA\[)?\s*([^<\]]+)/g) || []).forEach(x => { const v = x.replace(/.*>(?:<!\[CDATA\[)?\s*/, '').trim().toLowerCase(); av[v] = (av[v] || 0) + 1; });
  if (Object.keys(av).length) log('  g:availability:', av);
  const at = { true: (t.match(/available="true"/g) || []).length, false: (t.match(/available="false"/g) || []).length };
  if (at.true || at.false) log('  available=', at);
  ['quantity', 'quantity_in_stock', 'g:quantity', 'stock_quantity', 'g:sell_on_google_quantity', 'stock', 'amount', 'g:price', 'g:sale_price', 'price', 'oldprice', 'price_old', 'g:mpn', 'vendorCode', 'g:gtin', 'barcode'].forEach(tag => {
    const re = new RegExp('<' + tag.replace(':', '\\:') + '>(?:<!\\[CDATA\\[)?\\s*([^<\\]]*)', 'g');
    const vals = []; let m; while ((m = re.exec(t)) && vals.length < 200000) vals.push(m[1].trim());
    if (vals.length) {
      const nums = vals.map(v => parseFloat(String(v).replace(',', '.'))).filter(v => !isNaN(v));
      log('  <' + tag + '>: ' + vals.length + ' шт; приклади: ' + vals.slice(0, 6).join(' | ') + (nums.length ? '; >0: ' + nums.filter(v => v > 0).length + ', =0: ' + nums.filter(v => v === 0).length : ''));
    }
  });
  if (first) log('  приклад товару (обрізано):\n' + first.replace(/<(g:)?description>[\s\S]*?<\/(g:)?description>/g, '<description>…</description>').slice(0, 2500));
}
async function diagFeeds() {
  log('=== 1) MB_FEED_URL ===');
  if (!FEED) log('  секрет MB_FEED_URL порожній');
  else {
    log('  адреса:', maskUrl(FEED));
    try { const t0 = Date.now(); const r = await req(FEED, { timeout: 600000 }); log('  час', Math.round((Date.now() - t0) / 1000) + ' с'); log('  HTTP', r.status, r.type); feedStats('MB_FEED_URL', r.text()); } catch (e) { log('  помилка:', e.message); }
  }
  log('\n=== 2) Публічний 15.xml (для Prom) ===');
  try { const r = await req(BASE + '/media/export/15.xml'); log('  HTTP', r.status, r.type); feedStats('15.xml', r.text()); } catch (e) { log('  помилка:', e.message); }
}


async function diagExports() {
  log('\n=== 2б) Публічні вивантаження /media/export/N.xml ===');
  for (let n = 1; n <= 40; n++) {
    try {
      const r = await req(BASE + '/media/export/' + n + '.xml', { timeout: 60000 });
      if (r.status !== 200 || r.buf.length < 500) continue;
      const t = r.text();
      const items = t.split(/<item>|<offer\b/).length - 1;
      const first = (t.match(/<item>[\s\S]*?<\/item>/) || t.match(/<offer\b[\s\S]*?<\/offer>/) || [''])[0];
      const tags = {}; (first.match(/<([a-zA-Z_:]+)[\s>]/g) || []).forEach(x => { tags[x.slice(1, -1)] = 1; });
      const params = {}; (t.slice(0, 400000).match(/<param name="([^"]+)"/g) || []).forEach(x => { params[x.slice(13, -1)] = 1; });
      log('  ' + n + '.xml: ' + (r.buf.length / 1048576).toFixed(1) + ' МБ, товарів ' + items + ', теги: ' + Object.keys(tags).join(',') + '; param: ' + Object.keys(params).slice(0, 25).join(','));
      if (/quantity|stock|остат|залиш|кільк|колич/i.test(Object.keys(tags).join(',') + Object.keys(params).join(','))) feedStats(n + '.xml', t);
    } catch (e) {}
  }
}
async function diagApiJs() {
  log('\n=== 2в) /contents/shop/api/api.js ===');
  try {
    const r = await req(BASE + '/contents/shop/api/api.js');
    const t = r.text(); log('  HTTP ' + r.status + ', ' + t.length + ' симв.');
    const u = {}; (t.match(/["'`][^"'`\s]*(api|ajax|\/shop\/|basket|product|price|stock)[^"'`\s]*["'`]/gi) || []).forEach(x => { u[x.slice(1, -1)] = 1; });
    log('  рядки з api/product/price/stock: ' + Object.keys(u).slice(0, 80).join(' , '));
    log('  початок: ' + t.slice(0, 1500).replace(/\s+/g, ' '));
  } catch (e) { log('  помилка ' + e.message); }
}

/* ---------- 3) кабінет ---------- */
function forms(html, base) {
  const out = [];
  (html.match(/<form\b[\s\S]*?<\/form>/gi) || []).forEach(f => {
    const action = ((f.match(/\baction=["']([^"']*)["']/i) || [])[1] || '');
    const method = ((f.match(/\bmethod=["']([^"']*)["']/i) || [])[1] || 'get').toLowerCase();
    const inputs = [];
    (f.match(/<(input|select|textarea|button)\b[^>]*>/gi) || []).forEach(i => {
      const name = (i.match(/\bname=["']([^"']*)["']/i) || [])[1];
      const type = ((i.match(/\btype=["']([^"']*)["']/i) || [])[1] || i.match(/^<(\w+)/)[1]).toLowerCase();
      const value = (i.match(/\bvalue=["']([^"']*)["']/i) || [])[1] || '';
      if (name) inputs.push({ name, type, value });
    });
    let abs = base; try { abs = new URL(action || base, base).href; } catch (e) {}
    out.push({ action: abs, method, inputs });
  });
  return out;
}
function links(html, base) {
  const out = []; const seen = {};
  html.replace(/<a\b[^>]*\bhref=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi, (a, href, txt) => {
    let u; try { u = new URL(href, base).href; } catch (e) { return a; }
    if (seen[u] || /^(mailto|tel|javascript):/i.test(href)) return a;
    seen[u] = 1; out.push({ u, t: txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) });
    return a;
  });
  return out;
}
const title = (h) => ((h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/\s+/g, ' ').trim();
const isLoginPage = (h) => /type=["']password["']/i.test(h);

async function diagCabinet() {
  log('\n=== 3) Кабінет box.magbaby.ua ===');
  log('  секрети: MAGBABY_LOGIN ' + (LOGIN ? 'є (' + LOGIN.length + ' симв., ' + (/@/.test(LOGIN) ? 'схоже на e-mail' : /^\+?\d[\d\s()-]+$/.test(LOGIN) ? 'схоже на телефон' : 'інший формат') + ')' : 'НЕМАЄ') + ', MAGBABY_PASSWORD ' + (PASS ? 'є' : 'НЕМАЄ'));
  let page = null;
  for (const p of ['/client/product/list/', '/client/', '/client/login/', '/client/auth/']) {
    try {
      const r = await req(BASE + p);
      log('  GET ' + p + ' → ' + r.status + ' «' + title(r.text()) + '» ' + r.type + (isLoginPage(r.text()) ? ' [є поле пароля]' : ''));
      if (!page && isLoginPage(r.text())) page = r;
    } catch (e) { log('  GET ' + p + ' → помилка ' + e.message); }
  }
  if (!page) { log('  сторінку входу (поле пароля) не знайдено'); return; }
  const fs_ = forms(page.text(), page.url);
  fs_.forEach((f, i) => log('  форма #' + i + ': ' + f.method.toUpperCase() + ' ' + maskUrl(f.action) + ' поля: ' + f.inputs.map(x => x.name + ':' + x.type).join(', ')));
  // скрипти/ознаки платформи
  const h = page.text();
  log('  ознаки платформи:', ['opencart', 'catalog/view', 'wp-content', 'bitrix', 'laravel', 'csrf', 'magento', 'yii', 'drupal', 'shopify', 'prestashop', 'horoshop', 'vue', 'react', 'next', 'nuxt'].filter(k => h.toLowerCase().includes(k)).join(', ') || '—');
  if (!LOGIN || !PASS) { log('  немає секретів — вхід не пробую'); return; }
  const f = fs_.find(x => x.inputs.some(i => i.type === 'password')) || fs_[0];
  if (!f) { log('  форми входу немає (можливо, вхід через JS/API)'); return; }
  const body = new URLSearchParams();
  let uSet = false, pSet = false;
  f.inputs.forEach(i => {
    if (i.type === 'password' && !pSet) { body.set(i.name, PASS); pSet = true; }
    else if (!uSet && /(login|email|e-mail|mail|user|phone|tel|username)/i.test(i.name) && !/(remember|password)/i.test(i.name) && i.type !== 'checkbox' && i.type !== 'hidden') { body.set(i.name, LOGIN); uSet = true; }
    else if (i.type === 'hidden' || (i.type === 'checkbox' && /remember/i.test(i.name)) || (i.type === 'submit' && /log|auth|enter|вход|ok/i.test(i.name))) body.set(i.name, i.value || '1');
  });
  if (!uSet) { const t = f.inputs.find(i => (i.type === 'text' || i.type === 'email' || i.type === 'tel')); if (t) { body.set(t.name, LOGIN); uSet = true; } }
  log('  вхід: поле логіна ' + (uSet ? 'знайдено' : 'НЕ знайдено') + ', поле пароля ' + (pSet ? 'знайдено' : 'НЕ знайдено'));
  const r = await req(f.action, { method: 'POST', body: body.toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: page.url, Origin: BASE } });
  const ht = r.text();
  const ok = !isLoginPage(ht);
  log('  POST → ' + r.status + ' ' + maskUrl(r.url) + ' «' + title(ht) + '» → ' + (ok ? 'ВХІД УСПІШНИЙ (схоже)' : 'вхід НЕ вдався'));
  if (!ok) { const err = (ht.match(/class=["'][^"']*(error|alert|danger|invalid)[^"']*["'][^>]*>([\s\S]{0,300}?)</i) || [])[2]; if (err) log('  повідомлення: ' + err.replace(/\s+/g, ' ').trim()); return; }
  log('  куки сесії: ' + Object.keys(jar).join(', '));

  const vueH = ht;
  const paths = {}; (vueH.match(/["'`](\/[a-z0-9_\-]+\/[a-z0-9_\-\/]*)["'`]/gi) || []).forEach(x => { const p = x.slice(1, -1); if (!/\.(js|css|png|jpg|svg|gif|woff2?)$/i.test(p)) paths[p] = 1; });
  log('  шляхи в коді сторінки після входу: ' + Object.keys(paths).slice(0, 150).join(' '));
  for (const p of ['/client/', '/client/product/', '/client/product/list/?export=xls', '/client/product/list/?export=csv', '/client/product/export/', '/client/price/', '/client/storage/', '/client/order/']) {
    try { const q = await req(BASE + p); const tq = q.text(); log('  GET ' + p + ' → ' + q.status + ' «' + title(tq) + '» ' + (tq.length / 1024).toFixed(0) + ' КБ' + (/auth_password/.test(tq) ? ' [форма входу]' : '') + ' ' + tq.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300)); } catch (e) { log('  GET ' + p + ' помилка ' + e.message); }
  }


  // карта кабінету: головна після входу + сторінки з ключовими словами
  const KEY = /(client|export|price|прайс|ціни|цены|stock|склад|залиш|остат|катал|catalog|product|товар|xml|csv|xls|yml|feed|фід|фид|api|download|завантаж|скачат|drop|дроп|order|замовл|кабінет|кабинет|account|profile)/i;
  const visited = {}; const queue = [r.url, BASE + '/client/product/list/'];
  const allLinks = {};
  for (let n = 0; queue.length && n < 30; n++) {
    const u = queue.shift(); if (visited[u]) continue; visited[u] = 1;
    let p; try { p = n === 0 ? r : await req(u); if (n === 1) { const t1 = p.text(); log('\n  [list] текст сторінки (без скриптів, 4000 симв.): ' + t1.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000)); const sc = {}; (t1.match(/<script\b[^>]*src=["']([^"']+)/gi) || []).forEach(x => sc[x.replace(/.*src=["']/, '')] = 1); log('  [list] скрипти: ' + Object.keys(sc).join(' ')); const inl = (t1.match(/<script\b(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/gi) || []).map(x => x.replace(/\s+/g, ' ')).filter(x => /ajax|url|api|product|price|export/i.test(x)); log('  [list] інлайн-скрипти: ' + inl.join(' || ').slice(0, 5000)); } } catch (e) { log('  ' + maskUrl(u) + ' помилка ' + e.message); continue; }
    const t = p.text();
    const isFile = /(xml|csv|excel|spreadsheet|octet|json)/i.test(p.type) || /attachment/i.test(p.disp);
    log('\n  --- ' + maskUrl(u) + ' → ' + p.status + ' ' + p.type + (p.disp ? ' ' + p.disp : '') + ' «' + title(t) + '» ' + (p.buf.length / 1024).toFixed(0) + ' КБ');
    if (isFile) { log('  [ФАЙЛ] початок: ' + t.slice(0, 1500).replace(/\s+/g, ' ')); if (/xml/i.test(p.type) || /^\s*</.test(t)) feedStats(u, t); continue; }
    if (/json/i.test(p.type)) { log('  JSON: ' + t.slice(0, 1500)); continue; }
    // таблиці: заголовки + 2 рядки
    (t.match(/<table\b[\s\S]*?<\/table>/gi) || []).slice(0, 3).forEach((tb, i) => {
      const rows = (tb.match(/<tr\b[\s\S]*?<\/tr>/gi) || []).slice(0, 3).map(tr => (tr.match(/<t[hd]\b[\s\S]*?<\/t[hd]>/gi) || []).map(c => c.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)).join(' | '));
      log('  таблиця #' + i + ' (' + (tb.match(/<tr\b/gi) || []).length + ' рядків): ' + rows.join(' ⏎ '));
    });
    forms(t, p.url).forEach((f2, i) => log('  форма #' + i + ': ' + f2.method.toUpperCase() + ' ' + maskUrl(f2.action) + ' поля: ' + f2.inputs.map(x => x.name + ':' + x.type + (x.type === 'hidden' || x.type === 'select' ? '' : '')).join(', ')));
    // згадки про ajax/api у скриптах
    const api = {}; (t.match(/["'`](\/[a-z0-9_\-\/]*(api|ajax|export|price|stock|feed|download)[a-z0-9_\-\/.?=&]*)["'`]/gi) || []).forEach(x => { api[x.slice(1, -1)] = 1; });
    if (Object.keys(api).length) log('  API/ajax у коді сторінки: ' + Object.keys(api).slice(0, 40).join(', '));
    links(t, p.url).forEach(l => {
      if (!l.u.startsWith(BASE)) return;
      if (/logout|вихід|выход/i.test(l.u + l.t)) return;
      if (!allLinks[l.u]) allLinks[l.u] = l.t;
      if (KEY.test(l.u + ' ' + l.t) && !visited[l.u] && queue.indexOf(l.u) < 0) queue.push(l.u);
    });
  }
  log('\n  === усі посилання кабінету (' + Object.keys(allLinks).length + ') ===');
  Object.keys(allLinks).slice(0, 300).forEach(u => log('  ' + maskUrl(u) + '  — ' + allLinks[u]));
}

(async () => {
  log('Діагностика MagBaby ' + new Date().toISOString());
  try { await diagCabinet(); } catch (e) { log('cabinet: ' + e.stack); }
  save();
  if (process.env.MB_DIAG_FEED === '1') { try { await diagFeeds(); } catch (e) { log('feeds: ' + e.stack); } }
  save();
})();
