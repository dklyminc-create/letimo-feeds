"use strict";
// 30.12.2026 (Дмитро): у видачі Prom назва картки показувала один розмір («…, 74 см (6-9 міс)»), і здавалось, що інших немає.
// Для вибраних груп (_data/prom-size-range.json) ставимо в назву всі розміри групи, що є в наявності: «…, розміри 74, 80, 86, 92».
// Сам розмір різновиду лишається в характеристиці (фільтри й вибір у картці). Лише фід Prom; артикули й параметри не чіпаємо.
const fs = require("fs");
const path = require("path");
const TAIL = /,\s*(\d{2,3})(?:\s*[–-]\s*\d{2,3})?\s*см(?:\s*\([^)]*\))?\s*$/;
const un = (s) => String(s || "").replace(/<!\[CDATA\[|\]\]>/g, "").trim();
const tag = (b, t) => un((b.match(new RegExp("<" + t + ">([\\s\\S]*?)</" + t + ">")) || [])[1]);
function fix(xml, cfg) {
  const C = cfg || JSON.parse(fs.readFileSync(path.join(__dirname, "..", "_data", "prom-size-range.json"), "utf8"));
  const G = new Set(C.groups || []), V = new Set(C.vendors || []);
  const re = /<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, L = {};
  const gid = (a) => (a.match(/\bgroup_id="([^"]+)"/) || [])[1];
  const on = (g, b) => g && (G.has(g) || V.has(tag(b, "vendor")));
  for (const m of xml.matchAll(re)) { const g = gid(m[1]); if (!on(g, m[2])) continue;
    (L[g] = L[g] || []).push({ av: /\bavailable="true"/.test(m[1]), ua: tag(m[2], "name_ua"), ru: tag(m[2], "name") }); }
  const plan = {};
  for (const [g, A] of Object.entries(L)) {
    // у групі мають відрізнятися лише розміри: якщо назви без розміру різні (два кольори) — не чіпаємо, щоб не змішати наявність кольорів
    if (A.some((o) => !TAIL.test(o.ua) || !TAIL.test(o.ru)) || new Set(A.map((o) => o.ua.replace(TAIL, ""))).size > 1) { console.log("PSR: група " + g + " пропущена (різні назви або немає розміру)"); continue; }
    const S = (l) => [...new Set(l.map((o) => +o.ua.match(TAIL)[1]))].sort((a, b) => a - b);
    let s = S(A.filter((o) => o.av)); if (!s.length) s = S(A); if (s.length < 2) continue; // лишився один розмір — назва з ним і правдива
    plan[g] = s.join(", ");
  }
  let n = 0;
  const out = xml.replace(re, (w, a, b) => { const p = plan[gid(a)]; if (!p) return w; n++;
    const put = (x, t, word) => x.replace(new RegExp("<" + t + ">[\\s\\S]*?</" + t + ">"), (m) => "<" + t + "><![CDATA[" + un(m.replace(/^<[^>]+>|<\/[^>]+>$/g, "")).replace(TAIL, "") + ", " + word + " " + p + "]]></" + t + ">");
    return "<offer" + a + ">" + put(put(b, "name_ua", "розміри"), "name", "размеры") + "</offer>"; });
  console.log("PSR: розміри в назві — груп " + Object.keys(plan).length + ", різновидів " + n);
  return out;
}
module.exports = { fix };
