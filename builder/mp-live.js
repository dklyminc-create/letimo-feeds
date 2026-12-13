"use strict";
// 13.12.2026 (Дмитро: «перевір, чи всі розміщені товари справді продаються на маркетплейсах»).
// Лише читання: статуси карток у кабінетах Prom / Rozetka / Kasta / Епіцентр через їхні API.
// MODE=probe — показати структуру відповідей; MODE=full — пройти всі картки й зібрати статуси.
const fs = require("fs"), path = require("path");
const MODE = process.env.MODE || "probe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cut = (o, n = 1500) => JSON.stringify(o).slice(0, n);
async function get(url, headers) {
  for (let a = 0; a < 4; a++) {
    const r = await fetch(url, { headers });
    if (r.status === 429 || r.status >= 500) { await sleep(3000 * (a + 1)); continue; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = { _text: t.slice(0, 300) }; }
    return { s: r.status, j };
  }
  return { s: 0, j: {} };
}
const P = { Authorization: "Bearer " + (process.env.PROM_API_TOKEN || ""), Accept: "application/json" };
const K = { Authorization: process.env.KASTA_API_TOKEN || "", Accept: "application/json" };
const EP = { Authorization: "Bearer " + (process.env.EPICENTR_TOKEN || ""), Accept: "application/json" };
async function rzToken() {
  if (process.env.ROZETKA_API_TOKEN) return process.env.ROZETKA_API_TOKEN;
  const r = await fetch("https://api-seller.rozetka.com.ua/sites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: process.env.ROZETKA_LOGIN, password: Buffer.from(process.env.ROZETKA_PASSWORD || "").toString("base64") }) });
  const j = await r.json(); return j.content && j.content.access_token;
}
const tally = (m, k) => (m[k] = (m[k] || 0) + 1);
(async () => {
  const out = {};
  if (MODE === "probe") {
    for (const [n, u, h] of [["prom", "https://my.prom.ua/api/v1/products/list?limit=2", P],
      ["kasta", "https://hub.kasta.ua/api/products/list", K], ["kasta2", "https://hub.kasta.ua/api/products/list?page=2", K],
      ["epi1", "https://merchant-api.epicentrm.com.ua/v1/offers?page=1", EP], ["epi2", "https://merchant-api.epicentrm.com.ua/v2/offers?page=1", EP],
      ["epi3", "https://merchant-api.epicentrm.com.ua/v2/pim/products?page=1", EP], ["epi4", "https://merchant-api.epicentrm.com.ua/v1/products?page=1", EP]]) {
      const r = await get(u, h); const j = r.j || {};
      const arr = Object.values(j).find((v) => Array.isArray(v)) || (Array.isArray(j) ? j : []);
      console.log("MPLOG probe " + n + " HTTP " + r.s + " keys=" + Object.keys(j).join(",") + " n=" + arr.length + " meta=" + cut(Object.fromEntries(Object.entries(j).filter(([k, v]) => !Array.isArray(v))), 400));
      if (arr[0]) console.log("MPLOG probe " + n + " item " + cut(arr[0]));
    }
    const t = await rzToken();
    const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
    for (const u of ["/goods/all?page=1", "/items/search?page=1"]) {
      const r = await get("https://api-seller.rozetka.com.ua" + u, RH); const c = (r.j && r.j.content) || {};
      const arr = c.items || c.goods || c.data || [];
      console.log("MPLOG probe rozetka " + u + " HTTP " + r.s + " ckeys=" + Object.keys(c).join(",") + " n=" + arr.length + " meta=" + cut(c._meta || c.meta || {}, 300));
      if (arr[0]) console.log("MPLOG probe rozetka item " + cut(arr[0], 2500));
    }
    return;
  }
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
