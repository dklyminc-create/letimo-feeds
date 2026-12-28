"use strict";
// 28.12.2026: код категорії Епіцентру для жіночих трусиків (лише читання)
const A = "https://merchant-api.epicentrm.com.ua", H = { Authorization: "Bearer " + process.env.EPICENTR_TOKEN, Accept: "application/json" }, sl = (ms) => new Promise((r) => setTimeout(r, ms));
async function g(p) { for (let i = 0; i < 4; i++) { const r = await fetch(A + p, { headers: H }); if (r.status === 429 || r.status >= 500) { await sl(2000 * (i + 1)); continue; } const t = await r.text(); try { return { s: r.status, j: JSON.parse(t) }; } catch (e) { return { s: r.status, j: { raw: t.slice(0, 200) } }; } } return { s: 0, j: {} }; }
const ua = (t) => (((t || []).find((x) => x.languageCode === "ua") || {}).title || "");
(async () => {
  let p = 1, n = 1, tot = 0; do { const r = await g("/v2/pim/categories?page=" + p); if (r.s !== 200) { console.log("CK cat " + r.s + " " + JSON.stringify(r.j).slice(0, 300)); break; } n = r.j.pages || 1; for (const c of r.j.items || []) { tot++; const t = ua(c.translations); if (/трус|білизн|бюстг/i.test(t) || ["7210", "783", "3795"].includes(String(c.code))) console.log("CK cat " + JSON.stringify({ code: c.code, t, parent: c.parentCode, sets: (c.attributeSets || []).map((s) => s.code), del: c.deleted, kids: c.hasChildren })); } p++; } while (p <= n);
  console.log("CK всього категорій " + tot + ", сторінок " + n);
})();
