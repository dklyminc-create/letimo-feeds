// 16.12.2026: разово — повний склад атрибутів наборів 67 карток Епіцентру (для overrides фіду) -> _diag/epi-sets67.json
const fs = require('fs');
const API = 'https://merchant-api.epicentrm.com.ua', TOKEN = String(process.env.EPICENTR_TOKEN || '').trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(p) { for (let i = 0; i < 4; i++) { try { const r = await fetch(API + p, { headers: { Authorization: 'Bearer ' + TOKEN, Accept: 'application/json' } }); if (r.status === 200) return await r.json(); if (r.status === 429 || r.status >= 500) { await sleep(2000 * (i + 1)); continue; } return { _err: r.status }; } catch (e) { await sleep(2000); } } return { _err: 'fail' }; }
const ua = t => ((t || []).find(x => x.languageCode === 'ua') || {});
(async () => {
  const req = Object.keys(JSON.parse(fs.readFileSync('_diag/epi-opts67-req.json', 'utf8'))); const out = {};
  for (const set of req) { const sj = await get('/v2/pim/attribute-sets?filter%5Bcodes%5D%5B%5D=' + set); const s = (sj.items || [])[0] || {};
    out[set] = { n: ua(s.translations).title, a: (s.attributes || []).map(a => [a.code, a.type, ua(a.translations).title, !!a.isRequired, !!a.isSystem]) };
    console.log(set, out[set].n, out[set].a.length); }
  fs.writeFileSync('_diag/epi-sets67.json', JSON.stringify(out));
})();
