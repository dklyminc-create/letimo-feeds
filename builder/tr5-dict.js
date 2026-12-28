"use strict";
// 28.12.2026: Talvi на Kasta — у яких категоріях стоять картки (лише читання)
const fs = require("fs"); const sl = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => { const K = { Authorization: process.env.KASTA_API_TOKEN || "", Accept: "application/json" }; const F = {};
  for (const o of fs.readFileSync("kasta.xml", "utf8").matchAll(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g)) { if (!/<vendor>(?:<!\[CDATA\[)?\s*Talvi/i.test(o[2])) continue; const id = (o[1].match(/\bid="([^"]+)"/) || [])[1]; F[id.replace(/^rzid_/, "")] = [((o[2].match(/<name_ua>(?:<!\[CDATA\[)?([^<\]]+)/) || o[2].match(/<name>(?:<!\[CDATA\[)?([^<\]]+)/) || [])[1] || ""), (o[2].match(/<categoryId>([^<]+)/) || [])[1]]; }
  console.log("CK файл Talvi " + Object.keys(F).length);
  let cur = null, n = 0, t = 0; const seen = new Set(), C = {}; let shown = 0;
  for (let g = 0; g < 400; g++) { let r, j; for (let a = 0; a < 5; a++) { r = await fetch("https://hub.kasta.ua/api/products/list" + (cur ? "?cursor=" + cur : ""), { headers: K }); if (r.status === 200) break; await sl(4000 * (a + 1)); } if (r.status !== 200) { console.log("CK HTTP " + r.status); break; } j = await r.json(); const a = j.items || []; let fresh = 0;
    for (const p of a) { const id = String(p.unique_sku_id).replace(/^rzid_/, ""); if (seen.has(id)) continue; seen.add(id); fresh++; n++; if (!F[id]) continue; t++; if (shown++ < 2) console.log("CK зразок " + JSON.stringify(p).slice(0, 1800));
      const k = JSON.stringify([p.kind || p.kind_name || p.category || p.category_name || "", p.affiliation || p.affiliation_name || p.gender || ""]); (C[k] = C[k] || []).push(id + "|" + F[id][0] + "|" + p.status); }
    if (!fresh || !j.cursor || j.cursor === cur) break; cur = j.cursor; await sl(200); }
  console.log("CK кабінет " + n + ", Talvi " + t); for (const [k, v] of Object.entries(C).sort((a, b) => b[1].length - a[1].length)) console.log("CK кат " + v.length + " " + k + " " + v.slice(0, 2).join(" ; ").slice(0, 250));
})();
