"use strict";
// 28.12.2026: тире в описах на Prom після повного імпорту (лише читання)
(async () => { for (const id of ["3244831531", "3215791780", "3291754214", "3240119767"]) {
  const r = await fetch("https://my.prom.ua/api/v1/products/" + id, { headers: { Authorization: "Bearer " + process.env.PROM_API_TOKEN, "X-LANGUAGE": "uk" } }); const p = ((await r.json()) || {}).product || {}; 
  const L = p.description_multilang || {}; for (const [k, h] of [["base", p.description], ["uk", L.uk], ["ru", L.ru]]) { if (!h) continue; const t = h.replace(/<[^>]+>/g, "|").replace(/&nbsp;/g, " ").replace(/&mdash;/g, "—").replace(/&ndash;/g, "–"); console.log("CK " + id + " " + k + " " + (p.name || "").slice(0, 50) + " | мод " + p.date_modified + " | тире " + (t.match(/[—–]/g) || []).length + " | дірки " + JSON.stringify((t.match(/[а-яіїєґ»0-9A-Za-z] {2,}[а-яіїєґ«0-9A-Za-z][^|]{0,12}/gi) || []).slice(0, 5)) + " | " + ((t.match(/[^|]{0,25}[—–][^|]{0,25}/) || [""])[0])); }
} })();
