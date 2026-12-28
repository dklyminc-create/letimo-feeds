"use strict";
// 28.12.2026: довідники Rozetka й Епіцентру для жіночих трусиків (лише читання) → _diag/tr5-dict.json
const fs = require("fs"); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = { rz: {}, epi: {} };
async function J(u, H) { for (let i = 0; i < 4; i++) { try { const r = await fetch(u, { headers: H }); if (r.status === 200) return await r.json(); if (r.status === 429 || r.status >= 500) { await sleep(2500 * (i + 1)); continue; } return { _err: r.status, t: (await r.text()).slice(0, 200) }; } catch (e) { await sleep(2000); } } return { _err: "fail" }; }
const ua = (t) => (t || []).find((x) => x.languageCode === "ua") || {};
(async () => {
  let tok = process.env.ROZETKA_API_TOKEN;
  if (!tok) { const r = await fetch("https://api-seller.rozetka.com.ua/sites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: process.env.ROZETKA_LOGIN, password: Buffer.from(process.env.ROZETKA_PASSWORD || "").toString("base64") }) }); const j = await r.json(); tok = j.content && j.content.access_token; }
  const RH = { Authorization: "Bearer " + tok, "Content-Language": "uk", Accept: "application/json" };
  const found = {};
  for (const q of ["труси", "Жіночі труси", "трусики", "Комплекти трусів"]) { const j = await J("https://api-seller.rozetka.com.ua/market-categories/search?name=" + encodeURIComponent(q) + "&pageSize=100", RH); const l = (j.content && (j.content.marketCategorys || j.content.marketCategories || j.content.items)) || []; console.log("RZ", q, j._err || "", l.length, l.length ? "" : JSON.stringify(j).slice(0, 300)); l.forEach((c) => { found[c.category_id || c.id] = c; }); await sleep(400); }
  out.rz.cats = Object.values(found);
  for (const c of out.rz.cats.filter((c) => /труси|трусик/i.test(c.name || c.title || "")).slice(0, 12)) { const id = c.category_id || c.id; const j = await J("https://api-seller.rozetka.com.ua/market-categories/category-options?category_id=" + id, RH); let o = j.content || []; if (typeof o === "string") o = JSON.parse(o); const g = {}; for (const e of o) { const k = (g[e.name] = g[e.name] || { id: e.id, type: e.attr_type, filter: e.filter_type, req: e.is_required, vals: {} }); if (e.value_id) k.vals[e.value_name] = e.value_id; } out.rz[id] = g; console.log("RZ opt", id, c.name, Object.keys(g).length); await sleep(400); }
  const EH = { Authorization: "Bearer " + process.env.EPICENTR_TOKEN, Accept: "application/json" }, A = "https://merchant-api.epicentrm.com.ua";
  const sets = []; let p = 1, n = 1; do { const j = await J(A + "/v2/pim/attribute-sets?page=" + p, EH); if (j._err) { console.log("EPI", p, j._err); break; } n = j.pages || 1; (j.items || []).forEach((s) => sets.push(s)); p++; } while (p <= n);
  const T = sets.filter((s) => /трус|білизн|бюстг|панталон/i.test(ua(s.translations).title || "")); console.log("EPI наборів", sets.length, T.map((s) => s.code + ":" + ua(s.translations).title).join(" | "));
  for (const s of T.filter((s) => /трус|вагіт/i.test(ua(s.translations).title))) { const e = (out.epi[s.code] = { n: ua(s.translations).title, a: {} });
    for (const a of s.attributes || []) { const d = (e.a[a.code] = { n: ua(a.translations).title, t: a.type, r: !!a.isRequired, s: !!a.isSystem, o: {} }); if (["7210","6597"].includes(s.code) && /select/.test(a.type) && a.code !== "brand" && a.code !== "country_of_origin") { let q = 1, m = 1; do { const j = await J(`${A}/v2/pim/attribute-sets/${s.code}/attributes/${encodeURIComponent(a.code)}/options?page=${q}`, EH); if (j._err) break; m = j.pages || 1; (j.items || []).forEach((x) => { d.o[String(ua(x.translations).value || "").replace(/&#039;/g, "'")] = x.code; }); q++; } while (q <= m && q <= 20); } } }
  fs.mkdirSync("_diag", { recursive: true }); fs.writeFileSync("_diag/tr5-dict.json", JSON.stringify(out));
  const pick = (o) => { const e = Object.entries(o); return e.length < 90 ? e : e.filter(([n]) => /різнокол|мульти|бавов|еласт|рубч|сліп|серед|^[SMLX2]{1,3}$|китай|повсяк|^(4[0-9]|5[0-9])$|набір|компл|жін/i.test(n)).slice(0, 60); };
  console.log("DD cats " + JSON.stringify(out.rz.cats.map((c) => [c.category_id || c.id, c.name || c.title])));
  for (const [id, g] of Object.entries(out.rz)) if (id !== "cats") for (const [n, a] of Object.entries(g)) console.log("DD RZ " + id + " | " + n + " | " + a.id + " | " + a.type + " | " + a.filter + " | " + JSON.stringify(pick(a.vals)));
  for (const [id, g] of Object.entries(out.epi)) if (["7210", "6597"].includes(id)) for (const [c, a] of Object.entries(g.a)) console.log("DD EPI " + id + " | " + c + " | " + a.n + " | " + a.t + (a.r ? " *" : "") + (a.s ? " sys" : "") + " | " + JSON.stringify(pick(a.o)));
})();

