"use strict";
// 14.12.2026 (Дмитро: «так» на перевірку характеристик-фільтрів Rozetka). Лише читання.
// Для кожної категорії Rozetka з наявними товарами фіду: довідник характеристик категорії з API
// і скільки наших наявних товарів мають кожну характеристику заповненою.
const fs = require("fs");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function rzToken() {
  if (process.env.ROZETKA_API_TOKEN) return process.env.ROZETKA_API_TOKEN;
  const r = await fetch("https://api-seller.rozetka.com.ua/sites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: process.env.ROZETKA_LOGIN, password: Buffer.from(process.env.ROZETKA_PASSWORD || "").toString("base64") }) });
  const j = await r.json(); return j.content && j.content.access_token;
}
(async () => {
  const x = fs.readFileSync("rozetka.xml", "utf8");
  const rz = {}; for (const m of x.matchAll(/<category id="(\d+)"[^>]*rz_id="(\d+)"[^>]*>([^<]*)/g)) rz[m[1]] = { rz: m[2], name: m[3] };
  const by = {};
  for (const o of x.match(/<offer [^>]*>[\s\S]*?<\/offer>/g) || []) {
    if (!/available="true"/.test(o.slice(0, 80))) continue;
    const c = (o.match(/<categoryId>(\d+)/) || [])[1]; const r = rz[c]; if (!r) continue;
    const k = r.rz; (by[k] = by[k] || { name: r.name, n: 0, p: {} }).n++;
    for (const m of new Set([...o.matchAll(/<param name="([^"]+)"/g)].map((z) => z[1].trim().toLowerCase()))) by[k].p[m] = (by[k].p[m] || 0) + 1;
  }
  const t = await rzToken();
  const H = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
  const cats = Object.entries(by).sort((a, b) => b[1].n - a[1].n);
  let first = true; const res = [];
  for (const [id, c] of cats) {
    const r = await fetch("https://api-seller.rozetka.com.ua/market-categories/category-options?category_id=" + id, { headers: H });
    const j = await r.json().catch(() => ({}));
    let opts = j.content || []; if (typeof opts === "string") { try { opts = JSON.parse(opts); } catch (e) { opts = []; } }
    
    const g = {};
    for (const o of (Array.isArray(opts) ? opts : [])) { const nm = String(o.name || "").trim(); if (!nm) continue; const e = (g[nm] = g[nm] || { name: nm, filter: o.filter_type, type: o.attr_type, vals: 0, has: c.p[nm.toLowerCase()] || 0 }); e.vals++; }
    const u = Object.values(g);
    res.push({ id, name: c.name, n: c.n, opts: u });
    for (const o of u.filter((o) => o.filter && o.filter !== "disable")) console.log("RZLOG f " + id + " | " + c.name + " | " + o.name + " | " + o.filter + " | " + o.has + "/" + c.n);
    console.log("RZLOG cat " + id + " " + c.name + " наявних=" + c.n + " опцій=" + u.length + " фільтрів=" + u.filter((o) => o.filter && o.filter !== "disable").length + " HTTP " + r.status);
    await sleep(250);
  }
  fs.writeFileSync("rz-chars-audit.json", JSON.stringify(res));
  console.log("RZLOG done " + res.length);
})();
