// 16.12.2026 (Дмитро: «так вперед»): 67 карток Епіцентру в «Наповнення контентом» без обов'язкових полів.
// Разово: варіанти значень обов'язкових полів наборів цих карток (merchant API) -> _diag/epi-opts67.json.
const fs = require('fs');
const API = 'https://merchant-api.epicentrm.com.ua', TOKEN = String(process.env.EPICENTR_TOKEN || '').trim();
if (!TOKEN) { console.error('Немає EPICENTR_TOKEN'); process.exit(1); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(p) {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(API + p, { headers: { Authorization: 'Bearer ' + TOKEN, Accept: 'application/json' } });
      if (r.status === 200) return await r.json();
      if (r.status === 429 || r.status >= 500) { await sleep(2000 * (i + 1)); continue; }
      return { _err: r.status };
    } catch (e) { await sleep(2000); }
  }
  return { _err: 'fail' };
}
const ua = t => ((t || []).find(x => x.languageCode === 'ua') || {});
(async () => {
  const req = JSON.parse(fs.readFileSync('_diag/epi-opts67-req.json', 'utf8')); const out = {};
  for (const set of Object.keys(req)) {
    const sj = await get('/v2/pim/attribute-sets?filter%5Bcodes%5D%5B%5D=' + set); const s = (sj.items || [])[0] || {};
    out[set] = { n: ua(s.translations).title, a: {} };
    const defs = {}; (s.attributes || []).forEach(a => { defs[a.code] = a; });
    for (const c of req[set]) {
      const d = defs[c] || {}; const e = { n: ua(d.translations).title, t: d.type, r: !!d.isRequired, o: [] };
      if (/select/.test(d.type || '')) { let page = 1, pages = 1;
        do { const j = await get(`/v2/pim/attribute-sets/${set}/attributes/${encodeURIComponent(c)}/options?page=${page}`); if (j._err) { e.err = j._err; break; }
          pages = j.pages || 1; (j.items || []).forEach(o => e.o.push([o.code, String(ua(o.translations).value || '').replace(/&#039;/g, "'")])); page++;
        } while (page <= pages && page <= 60); }
      out[set].a[c] = e;
    }
    console.log(set, out[set].n, Object.keys(out[set].a).map(c => c + ':' + out[set].a[c].o.length).join(' '));
  }
  fs.mkdirSync('_diag', { recursive: true }); fs.writeFileSync('_diag/epi-opts67.json', JSON.stringify(out));
})();
