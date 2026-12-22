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

// Хорошоп: оригінал ШІ-фото (…/content/images/N/ID_+hash.png) іноді віддає 404, а стиснута копія того ж фото жива:
// …/content/images/N/1440x1800l80mc0/ID.png — тоді у фіді підміняємо биту адресу на живу копію, а не прибираємо фото.
const FB_RX = /^(https?:\/\/[^/]+\/content\/images\/\d+\/)(\d+)_(?:\+|%2B)[0-9a-f]+\.(png|jpe?g)$/i;
// 13.12.2026: у частини фото (новорічні піжами) і оригінал, і 1440x1800 віддають 404, а копія 800x1000l80nn0 (та, що в Google-фіді) жива —
// пробуємо копії по черзі, у кеш пишемо першу живу. Без цього 9 піжам потрапили на Prom без жодного фото.
const FB_SIZES = ['1440x1800l80mc0', '800x1000l80nn0'];
const fbUrls = (u) => { const m = FB_RX.exec(u); return m ? FB_SIZES.map((z) => m[1] + z + '/' + m[2] + '.' + m[3].toLowerCase()) : []; };

const PIC_RX = /[ \t]*<picture>([^<]*)<\/picture>[ \t]*\r?\n?/g;

// 22.12.2026: Rozetka сама завантажує фото і мовчки пропускає ті, що в момент завантаження віддали 404.
// Оригінали ШІ-фото на Хорошопі періодично «блимають» 404 — через це після оновлення 21.12 на картках LETIMO
// пропало ШІ-фото спереду (а то й обидва ШІ-фото), і головним стало фото ззаду або старе з вішалки.
// Тому в rozetka.xml для товарів бренду LETIMO перші 2 фото (ШІ спереду, ШІ ззаду) ЗАВЖДИ даємо стабільною
// копією 1440x1800 (якщо вона жива), навіть коли оригінал зараз відповідає.
const STABLE_FIRST = 2;
function stableWanted(file, text) {
  const want = new Set();
  if (!/rozetka[^/]*\.xml$/i.test(file)) return want;
  const re = /<offer\b[^>]*>([\s\S]*?)<\/offer>/g; let m;
  while ((m = re.exec(text))) {
    if (!/<vendor>\s*(?:<!\[CDATA\[)?\s*LETIMO\s*(?:\]\]>)?\s*<\/vendor>/i.test(m[1])) continue;
    let k = 0, p; const pr = /<picture>([^<]*)<\/picture>/g;
    while ((p = pr.exec(m[1])) && k < STABLE_FIRST) { k++; const u = unesc(p[1]); if (FB_RX.test(u)) want.add(u); }
  }
  return want;
}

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
  const stable = new Set();
  files.forEach((f) => { const t = texts[f] = readFeed(f); let m; PIC_RX.lastIndex = 0; while ((m = PIC_RX.exec(t))) all.add(unesc(m[1])); stableWanted(f, t).forEach((u) => stable.add(u)); });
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
  // биті оригінали Хорошопу — перевіряємо живу копію (кеш 'fb:'+url = [1|0, мітка, адреса копії])
  const fbTodo = [];
  all.forEach((u) => { const c = cache.u[u]; if (!stable.has(u) && (!c || c[0] !== 0)) return; const cands = fbUrls(u); if (!cands.length) return;
    const f = cache.u['fb:' + u]; if (!f || now - f[1] > (f[0] ? OK_TTL : BAD_TTL) || (!f[0] && f[3] !== FB_SIZES.length)) fbTodo.push([u, cands]); });
  let j = 0, nFb = 0;
  await Promise.all(Array.from({ length: CONC }, async () => {
    while (j < fbTodo.length && Date.now() - t0 < BUDGET_MS + 60e3) {
      const [u, cands] = fbTodo[j++];
      let got = null, unknown = false;
      for (const cand of cands) { const v = await probe(cand); if (v === 1) { got = cand; break; } if (v === null) unknown = true; }
      if (got) { cache.u['fb:' + u] = [1, Date.now(), got]; nFb++; }
      else if (!unknown) cache.u['fb:' + u] = [0, Date.now(), cands[0], FB_SIZES.length];
    }
  }));
  if (fbTodo.length) console.log('pic-check: живих копій битих оригіналів перевірено ' + fbTodo.length + ', живі ' + nFb);
  // прибираємо з кешу фото, яких уже немає в жодному фіді та які старші за 30 днів
  Object.keys(cache.u).forEach((u) => { if (!all.has(u.replace(/^fb:/, '')) && now - cache.u[u][1] > 30 * 864e5) delete cache.u[u]; });
  cache.t = Date.now();
  try { fs.mkdirSync(path.dirname(CACHE_F), { recursive: true }); fs.writeFileSync(CACHE_F, JSON.stringify(cache)); } catch (e) { console.log('pic-check: кеш не збережено — ' + e.message); }
  console.log('pic-check: перевірено ' + done + ' з ' + todo.length + ' (биті ' + nBad + ', без відповіді ' + nUnk + ') за ' + Math.round((Date.now() - t0) / 1000) + ' с');

  const isBad = (raw) => { const c = cache.u[unesc(raw)]; return !!c && c[0] === 0; };
  files.forEach((f) => {
    let removed = 0, offersHit = 0, offersNoPic = 0, swapped = 0, stabled = 0;
    const samples = [];
    const fWant = stableWanted(f, texts[f]);
    const out = texts[f].replace(/<(offer|item)\b[^>]*>[\s\S]*?<\/\1>/g, (o) => {
      let n = 0;
      const o2 = o.replace(PIC_RX, (p, u) => {
        if (fWant.has(unesc(u))) { const fs1 = cache.u['fb:' + unesc(u)]; if (fs1 && fs1[0] === 1 && fs1[2]) { stabled++; return p.replace(u, fs1[2]); } }
        if (!isBad(u)) return p;
        // 13.12.2026: та сама картинка буває в двох написаннях (+ і %2B) — беремо живу копію з будь-якого
        const uu = unesc(u), alt = uu.indexOf('%2B') >= 0 ? uu.replace(/%2B/g, '+') : uu.replace(/_\+/g, '_%2B');
        const fbA = cache.u['fb:' + uu], fbB = cache.u['fb:' + alt];
        const fb = fbA && fbA[0] === 1 ? fbA : fbB;
        if (fb && fb[0] === 1 && fb[2]) { swapped++; return p.replace(u, fb[2]); } // жива копія замість битого оригіналу
        n++; if (samples.length < 5) samples.push(unesc(u)); return '';
      });
      if (!n) return o2;
      removed += n; offersHit++;
      if (!/<picture>/.test(o2)) offersNoPic++;
      return o2;
    });
    if (swapped) console.log('pic-check: ' + path.basename(f) + ' — замінено битих оригіналів на живі копії: ' + swapped);
    if (fWant.size) console.log('pic-check: ' + path.basename(f) + ' — LETIMO перші ШІ-фото на стабільній копії 1440x1800: ' + stabled + ' з ' + fWant.size);
    if (removed || swapped || stabled) {
      writeFeed(f, out);
      console.log('pic-check: ' + path.basename(f) + ' — прибрано битих фото ' + removed + ' у ' + offersHit + ' товарах (товари лишились у фіді' + (offersNoPic ? '; без жодного живого фото: ' + offersNoPic : '') + ')');
      samples.forEach((s) => console.log('  бите: ' + s));
    } else console.log('pic-check: ' + path.basename(f) + ' — битих фото немає');
  });
}

module.exports = { checkFeeds, probe };
