'use strict';
/**
 * 02.12.2026: перевірка фото у фідах маркетплейсів (Епіцентр, Prom, Kasta, Rozetka).
 * Биті фото (404/410 або сторінка замість картинки) маркетплейс не може завантажити —
 * і через одне таке фото відхиляє ВЕСЬ товар. Тут биті <picture> прибираються з фіду,
 * а сам товар лишається з рештою фото. Товари з фіду цей крок НІКОЛИ не прибирає.
 *
 * Кеш результатів — _data/pic-check.json: { t, u: { url: [код, мітка часу] } }
 *   код: 1 = фото живе, 0 = бите. Живі перевіряються раз на добу, биті — щогодини (раптом фото повернули).
 * Якщо сервер недоступний / тайм-аут / незрозуміла відповідь — фото вважається живим (нічого не прибираємо навмання).
 * Вимкнути: змінна середовища PIC_CHECK=0.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CACHE_F = path.join(__dirname, '..', '_data', 'pic-check.json');
const OK_TTL = 864e5, BAD_TTL = 36e5; // живі — раз на добу, биті — щогодини
const CONC = Number(process.env.PIC_CHECK_CONC || 24);
const BUDGET_MS = Number(process.env.PIC_CHECK_BUDGET_MS || 8 * 60e3); // не довше 8 хв за запуск; решта — наступного разу
const TIMEOUT_MS = 20000;

const unesc = (s) => String(s).trim().replace(/^<!\[CDATA\[|\]\]>$/g, '').trim()
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");

async function probe(url) {
  // 0 = бите, 1 = живе, null = невідомо (не прибираємо)
  const one = async (method) => {
    const headers = { 'User-Agent': 'Mozilla/5.0 (letimo-feeds pic-check)', Accept: 'image/*,*/*;q=0.8' };
    if (method === 'GET') headers.Range = 'bytes=0-1023';
    const r = await fetch(url, { method, headers, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
    try { if (method === 'GET' && r.body) await r.body.cancel(); } catch (e) {}
    return { code: r.status, type: String(r.headers.get('content-type') || '').toLowerCase(), len: r.headers.get('content-length') };
  };
  const verdict = (x) => {
    if (x.code === 404 || x.code === 410) return 0;
    if (x.code >= 200 && x.code < 300) {
      if (/^text\/html/.test(x.type)) return 0; // замість фото — сторінка (напр. «не знайдено» з кодом 200)
      if (x.len === '0') return 0;
      return 1;
    }
    return null;
  };
  let v = null;
  try { v = verdict(await one('HEAD')); } catch (e) { v = null; }
  if (v === 1) return 1;
  // HEAD не відповів «живе» — перепитуємо звичайним GET (деякі сервери не вміють HEAD)
  try { const g = verdict(await one('GET')); if (g !== null) return g; } catch (e) {}
  return v === 0 ? 0 : null;
}

function readFeed(f) {
  const buf = fs.readFileSync(f);
  return /\.gz$/.test(f) ? zlib.gunzipSync(buf).toString('utf8') : buf.toString('utf8');
}
function writeFeed(f, text) {
  const buf = Buffer.from(text, 'utf8');
  fs.writeFileSync(f, /\.gz$/.test(f) ? zlib.gzipSync(buf, { level: 9 }) : buf);
}

const PIC_RX = /[ \t]*<picture>([^<]*)<\/picture>[ \t]*\r?\n?/g;

// 02.12.2026: у Хорошопі частина ОРИГІНАЛІВ фото (особливо ШІ-фото LETIMO у .png) віддає 404,
// хоча на сайті те саме фото показується зі зменшеної копії /content/images/N/1440x1800l80mc0/ID.ext.
// Для такого битого фото пробуємо цю копію — якщо вона жива, ставимо її у фід замість оригіналу.
const FB_RX = /^(https?:\/\/[^/]+\/content\/images\/\d+\/)(\d+)_(?:\+|%2B)[0-9a-f]+\.(png|jpe?g)$/i;
const fbUrl = (u) => { const m = FB_RX.exec(u); return m ? m[1] + '1440x1800l80mc0/' + m[2] + '.' + m[3].toLowerCase() : null; };

async function checkFeeds(files) {
  files = Array.from(new Set(files)).filter((f) => /\.xml(\.gz)?$/.test(f) && fs.existsSync(f));
  if (!files.length) return;
  if (process.env.PIC_CHECK === '0') { console.log('pic-check: вимкнено (PIC_CHECK=0)'); return; }
  const t0 = Date.now();
  let cache = { t: 0, u: {} };
  try { cache = JSON.parse(fs.readFileSync(CACHE_F, 'utf8')); cache.u = cache.u || {}; } catch (e) {}
  const now = Date.now();
  const all = new Set();
  const texts = {};
  files.forEach((f) => { const t = texts[f] = readFeed(f); let m; PIC_RX.lastIndex = 0; while ((m = PIC_RX.exec(t))) all.add(unesc(m[1])); });
  const todo = [];
  all.forEach((u) => { const c = cache.u[u]; if (!c || now - c[1] > (c[0] ? OK_TTL : BAD_TTL)) todo.push(u); });
  // спершу ті, що ще ні разу не перевірялись, потім прострочені
  todo.sort((a, b) => (cache.u[a] ? 1 : 0) - (cache.u[b] ? 1 : 0));
  console.log('pic-check: фото у фідах ' + all.size + ', перевіряю ' + todo.length);
  let i = 0, done = 0, nBad = 0, nUnk = 0;
  const worker = async () => {
    while (i < todo.length && Date.now() - t0 < BUDGET_MS) {
      const u = todo[i++];
      if (!/^https?:\/\//i.test(u)) { cache.u[u] = [0, Date.now()]; nBad++; done++; continue; }
      const v = await probe(u);
      if (v === null) { nUnk++; if (!cache.u[u]) cache.u[u] = [1, Date.now() - OK_TTL + BAD_TTL]; } // невідомо — перевіримо ще раз за годину
      else { cache.u[u] = [v, Date.now()]; if (!v) nBad++; }
      done++;
    }
  };
  await Promise.all(Array.from({ length: CONC }, worker));
  // запасні копії для битих фото (кеш під ключем 'fb:' + url: [1|0, час, запасний url])
  const fbTodo = [];
  all.forEach((u) => { const c = cache.u[u]; if (c && c[0] === 0 && fbUrl(u)) { const f = cache.u['fb:' + u]; if (!f || now - f[1] > (f[0] ? OK_TTL : BAD_TTL)) fbTodo.push(u); } });
  let j = 0, nFb = 0;
  const fbWorker = async () => {
    while (j < fbTodo.length && Date.now() - t0 < BUDGET_MS + 60e3) {
      const u = fbTodo[j++], cand = fbUrl(u);
      const v = await probe(cand);
      if (v !== null) { cache.u['fb:' + u] = [v, Date.now(), cand]; if (v) nFb++; }
    }
  };
  await Promise.all(Array.from({ length: CONC }, fbWorker));
  if (fbTodo.length) console.log('pic-check: запасні копії перевірено ' + Math.min(j, fbTodo.length) + ', живих ' + nFb);
  // прибираємо з кешу фото, яких уже немає в жодному фіді та які старші за 30 днів
  Object.keys(cache.u).forEach((u) => { if (!all.has(u.replace(/^fb:/, '')) && now - cache.u[u][1] > 30 * 864e5) delete cache.u[u]; });
  cache.t = Date.now();
  try { fs.mkdirSync(path.dirname(CACHE_F), { recursive: true }); fs.writeFileSync(CACHE_F, JSON.stringify(cache)); } catch (e) { console.log('pic-check: кеш не збережено — ' + e.message); }
  console.log('pic-check: перевірено ' + done + ' з ' + todo.length + ' (биті ' + nBad + ', без відповіді ' + nUnk + ') за ' + Math.round((Date.now() - t0) / 1000) + ' с');

  const isBad = (raw) => { const c = cache.u[unesc(raw)]; return !!c && c[0] === 0; };
  const fbOf = (raw) => { const f = cache.u['fb:' + unesc(raw)]; return f && f[0] === 1 ? f[2] : null; };
  files.forEach((f) => {
    let removed = 0, offersHit = 0, offersNoPic = 0, swapped = 0;
    const samples = [];
    const out = texts[f].replace(/<(offer|item)\b[^>]*>[\s\S]*?<\/\1>/g, (o) => {
      let n = 0;
      let sw = 0;
      const o2 = o.replace(PIC_RX, (p, u) => { if (!isBad(u)) return p; const fb = fbOf(u); if (fb) { sw++; return p.replace(u, fb.replace(/&/g, '&amp;')); } n++; if (samples.length < 5) samples.push(unesc(u)); return ''; });
      swapped += sw;
      if (!n) return sw ? o2 : o;
      removed += n; offersHit++;
      if (!/<picture>/.test(o2)) offersNoPic++;
      return o2;
    });
    if (swapped) console.log('pic-check: ' + path.basename(f) + ' — замінено битих оригіналів на живі копії: ' + swapped);
    if (removed || swapped) writeFeed(f, out);
    if (removed) {
      console.log('pic-check: ' + path.basename(f) + ' — прибрано битих фото ' + removed + ' у ' + offersHit + ' товарах (товари лишились у фіді' + (offersNoPic ? '; без жодного живого фото: ' + offersNoPic : '') + ')');
      samples.forEach((s) => console.log('  бите: ' + s));
    } else console.log('pic-check: ' + path.basename(f) + ' — битих фото немає');
  });
}

module.exports = { checkFeeds, probe };
