"use strict";
// 22.12.2026: Rozetka «Товари → На підтвердження» через API продавця.
// MODE=docs  — знайти в документації API ендпоінти підтвердження змін (лише читання)
// MODE=list  — показати товари, що чекають підтвердження, з різницею полів (лише читання)
// MODE=approve — підтвердити зміни (лише товари, артикул яких відповідає FILTER, за замовчуванням LETIMO)
const MODE = process.env.MODE || "docs";
const FILTER = new RegExp(process.env.FILTER || "^LT|LETIMO", "i");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cut = (x, n) => { const s = typeof x === "string" ? x : JSON.stringify(x); return s.length > n ? s.slice(0, n) + "…" : s; };
async function rzToken() {
  if (process.env.ROZETKA_API_TOKEN) return process.env.ROZETKA_API_TOKEN;
  const r = await fetch("https://api-seller.rozetka.com.ua/sites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: process.env.ROZETKA_LOGIN, password: Buffer.from(process.env.ROZETKA_PASSWORD || "").toString("base64") }) });
  const j = await r.json(); return j.content && j.content.access_token;
}
async function req(method, url, headers, body) {
  for (let a = 0; a < 4; a++) {
    const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429 || r.status >= 500) { await sleep(3000 * (a + 1)); continue; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = { _text: t.slice(0, 500) }; }
    return { s: r.status, j, t };
  }
  return { s: 0, j: {}, t: "" };
}
(async () => {
  if (MODE === "grep") {
    const r = await req("GET", "https://api-seller.rozetka.com.ua/apidoc/api_data.json", {});
    const arr = Array.isArray(r.j) ? r.j : [];
    const rx = new RegExp(process.env.GREP || "підтвердж|оновлен|змін", "i");
    arr.filter((e) => rx.test((e.title || "") + " " + (e.description || "") + " " + (e.url || ""))).forEach((e) =>
      console.log("RZC api " + String(e.type).toUpperCase() + " " + e.url + " | " + e.title + " | " + cut(String(e.description || "").replace(/<[^>]+>/g, " "), 200) +
        " | params " + cut(Object.values((e.parameter && e.parameter.fields) || {}).flat().map((p) => p.field + (p.optional ? "?" : "") + ":" + p.type), 400) +
        " | ex " + cut(((e.parameter && e.parameter.examples) || []).map((x) => x.content), 400)));
    return;
  }
  if (MODE === "docs") {
    const base = "https://api-seller.rozetka.com.ua/apidoc/";
    const pages = ["", "v2.html", "classic.html"];
    const found = new Set();
    for (const p of pages) {
      const r = await req("GET", base + p, {});
      const links = [...String(r.t).matchAll(/(?:src|href|url)\s*[=:]\s*["']([^"']+\.(?:json|ya?ml|js))["']/gi)].map((m) => m[1]);
      console.log("RZC docs page " + p + " HTTP " + r.s + " links " + cut(links, 600));
      if (!p) console.log("RZC docs html " + cut(String(r.t).replace(/\s+/g, " "), 3000));
      [...String(r.t).matchAll(/href=["']([^"'#]+)["']/gi)].forEach((m) => found.add(new URL(m[1], base + p).href));
      links.forEach((l) => found.add(new URL(l, base + p).href));
    }
    for (const g of ["api_data.js", "api_data.json", "api_project.js", "main.js", "api_data.min.js"]) found.add(base + g);
    for (const u of found) {
      const r = await req("GET", u, {});
      const t = String(r.t || "");
      const hits = [...new Set([...t.matchAll(/["'](\/[a-z0-9_\-\/{}]*(?:confirm|approv|need|moderat|change)[a-z0-9_\-\/{}]*)["']/gi)].map((m) => m[1]))];
      console.log("RZC spec " + u + " HTTP " + r.s + " len " + t.length + " hits " + cut(hits, 1500));
      if (hits.length) {
        for (const h of hits.slice(0, 15)) {
          const i = t.indexOf(h); console.log("RZC ctx " + h + " :: " + t.slice(i, i + 900).replace(/\s+/g, " "));
        }
      }
    }
    return;
  }
  const t = await rzToken(); const H = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json", "Content-Type": "application/json" };
  const LIST = process.env.LIST_PATH || "/items/need-confirm";
  if (MODE === "list" || MODE === "approve") {
    const items = []; let pages = 1;
    for (let pg = 1; pg <= pages && pg <= 50; pg++) {
      const r = await req("GET", "https://api-seller.rozetka.com.ua" + LIST + (LIST.includes("?") ? "&" : "?") + "page=" + pg + "&pageSize=100", H);
      if (pg === 1) console.log("RZC list HTTP " + r.s + " " + cut(r.j, 1500));
      const c = (r.j && r.j.content) || {}; const a = c.items || c.data || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break;
      items.push(...a); await sleep(150);
    }
    console.log("RZC list всього " + items.length);
    const mine = items.filter((p) => FILTER.test(String(p.article || p.price_article || "")) || FILTER.test(String(p.name_ua || p.name || "")));
    console.log("RZC list під фільтр " + mine.length);
    mine.slice(0, 5).forEach((p) => console.log("RZC item " + cut(p, 1500)));
    if (MODE === "approve") {
      const AP = process.env.APPROVE_PATH; if (!AP) { console.log("RZC approve: не задано APPROVE_PATH"); return; }
      const ids = mine.map((p) => p.id || p.item_id || p.rz_item_id).filter(Boolean);
      for (let i = 0; i < ids.length; i += 50) {
        const part = ids.slice(i, i + 50);
        const r = await req(process.env.APPROVE_METHOD || "POST", "https://api-seller.rozetka.com.ua" + AP, H, JSON.parse((process.env.APPROVE_BODY || '{"ids":__IDS__}').replace("__IDS__", JSON.stringify(part))));
        console.log("RZC approve " + part.length + " HTTP " + r.s + " " + cut(r.j, 600));
        await sleep(500);
      }
    }
  }
})();
