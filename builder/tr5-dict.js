"use strict";
// 28.12.2026: довідник Епіцентру 8960 «Труси» (лише читання)
const A = "https://merchant-api.epicentrm.com.ua", H = { Authorization: "Bearer " + process.env.EPICENTR_TOKEN, Accept: "application/json" }, sl = (ms) => new Promise((r) => setTimeout(r, ms));
async function g(p) { for (let i = 0; i < 4; i++) { const r = await fetch(A + p, { headers: H }); if (r.status === 429 || r.status >= 500) { await sl(2000 * (i + 1)); continue; } return r.status === 200 ? await r.json() : { _e: r.status }; } return { _e: 0 }; }
const ua = (t) => ((t || []).find((x) => x.languageCode === "ua") || {});
(async () => {
  const s = ((await g("/v2/pim/attribute-sets?filter%5Bcodes%5D%5B%5D=8960")).items || [])[0]; if (!s) return console.log("CK немає набору");
  for (const a of s.attributes || []) { const o = []; if (/select/.test(a.type) && !["brand", "country_of_origin"].includes(a.code)) { let p = 1, n = 1; do { const j = await g(`/v2/pim/attribute-sets/8960/attributes/${encodeURIComponent(a.code)}/options?page=${p}`); if (j._e !== undefined) break; n = j.pages || 1; (j.items || []).forEach((x) => o.push([String(ua(x.translations).value || "").replace(/&#039;/g, "'"), x.code])); p++; } while (p <= n && p <= 25); }
    console.log("CK " + a.code + " | " + ua(a.translations).title + " | " + a.type + (a.isRequired ? " *" : "") + (a.isSystem ? " sys" : "") + " | " + o.length + " | " + JSON.stringify(o.length < 60 ? o : o.filter(([n]) => /різнокол|бавов|еласт|рубч|сліп|серед|^[SMLX2]{1,3}$|повсяк|однотон|жін|^труси|набір|чорний|^синій|^сірий|м'ятн|^рожев|комфорт|всесез/i.test(n)).slice(0, 40))); }
})();
