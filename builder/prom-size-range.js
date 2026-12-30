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
    (L[g] = L[g] || []).push({ id: (m[1].match(/\bid="([^"]+)"/) || [])[1], av: /\bavailable="true"/.test(m[1]), ua: tag(m[2], "name_ua"), ru: tag(m[2], "name") }); }
  // 30.12.2026 (Дмитро: «щось багато дублів» → «так»): усі розміри — лише в назві ГОЛОВНОЇ картки групи (перша у файлі = основна в кабінеті,
  // її Prom показує першою; якщо її немає в наявності — перша наявна). Решта різновидів лишають свій розмір, щоб у видачі не виглядали дублями.
  const plan = {}, head = {};
  for (const [g, A] of Object.entries(L)) {
    // у групі мають відрізнятися лише розміри: якщо назви без розміру різні (два кольори) — не чіпаємо, щоб не змішати наявність кольорів
    if (A.some((o) => !TAIL.test(o.ua) || !TAIL.test(o.ru)) || new Set(A.map((o) => o.ua.replace(TAIL, ""))).size > 1) { console.log("PSR: група " + g + " пропущена (різні назви або немає розміру)"); continue; }
    const S = (l) => [...new Set(l.map((o) => +o.ua.match(TAIL)[1]))].sort((a, b) => a - b);
    let s = S(A.filter((o) => o.av)); if (!s.length) s = S(A);
    plan[g] = s.length > 1 ? s.join(", ") : ""; head[g] = s.length > 1 ? (A.find((o) => o.av) || A[0]).id : null;
  }
  // 30.12.2026 (проба, Дмитро: «давай давай»): у списку Prom видно лише два рядки назви, тож у групах cfg.front розміри йдуть одразу
  // після виду виробу: «Ромпер 74–92 см дитячий флісовий з кишенями LETIMO, сірий». Три й більше розмірів поспіль — діапазон, пропуски видно.
  const FRONT = new Set(C.front || []), LAD = [50, 56, 62, 68, 74, 80, 86, 92, 98, 104, 110, 116, 122, 128];
  const short = (p) => { const r = []; for (const x of p.split(", ").map(Number)) { const l = r[r.length - 1], i = LAD.indexOf(x); if (l && i > 0 && LAD[i - 1] === l[l.length - 1]) l.push(x); else r.push([x]); }
    return r.map((l) => (l.length > 2 ? l[0] + "-" + l[l.length - 1] /* саме дефіс: довге тире Prom з назви викидає */ : l.join(", "))).join(", "); };
  const front = (t, p) => { const m = t.match(/^(?:(Дитяч|Детск)(\S+)\s+)?(\S+)\s+([\s\S]*)$/); if (!m) return null;
    return m[3][0].toUpperCase() + m[3].slice(1) + " " + short(p) + " см " + (m[1] ? m[1].toLowerCase() + m[2] + " " : "") + m[4]; };
  let n = 0;
  const out = xml.replace(re, (w, a, b) => { const p = plan[gid(a)]; if (p === undefined) return w; n++;
    // 30.12.2026 14:12 (Дмитро: «так»): решта карток — свій розмір теж на початку, вік у кінці: «Ромпер 86 см дитячий … LETIMO, шоколадний, 12-18 міс»
    if ((a.match(/\bid="([^"]+)"/) || [])[1] !== head[gid(a)]) {
      if (!C.front_all) return w;
      const own = (x, t) => x.replace(new RegExp("<" + t + ">[\\s\\S]*?</" + t + ">"), (m) => { const v = un(m.replace(/^<[^>]+>|<\/[^>]+>$/g, "")), k = v.match(TAIL), f = k && front(v.replace(TAIL, "").replace(/\.$/, ""), k[1]);
        if (!f) return m; const age = (k[0].match(/\(([^)]*)\)/) || [])[1]; return "<" + t + "><![CDATA[" + f + (age ? ", " + age : "") + "]]></" + t + ">"; });
      return "<offer" + a + ">" + own(own(b, "name_ua"), "name") + "</offer>";
    }
    const ttl = (t, word) => ((C.front_all || FRONT.has(gid(a))) && front(t, p)) || t + ", " + word + " " + p;
    const put = (x, t, word) => x.replace(new RegExp("<" + t + ">[\\s\\S]*?</" + t + ">"), (m) => "<" + t + "><![CDATA[" + ttl(un(m.replace(/^<[^>]+>|<\/[^>]+>$/g, "")).replace(TAIL, ""), word).replace(/\.$/, "") + "]]></" + t + ">");
    return "<offer" + a + ">" + put(put(b, "name_ua", "розміри"), "name", "размеры") + "</offer>"; });
  console.log("PSR: розміри в назві — груп " + Object.keys(plan).length + ", різновидів " + n);
  return out;
}
module.exports = { fix };
