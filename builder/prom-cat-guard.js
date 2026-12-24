"use strict";
// 24.12.2026 (Дмитро: «Нехай Prom визначає категорії сам, окрім тупих, типу шапка-шолом у шоломи для велосипедів»).
// Правило: у фід іде та категорія, що зараз стоїть у кабінеті Prom (_data/prom-cats.json, оновлюється щодня). Нові товари — без категорії, її визначає Prom.
// Виняток — явна дурниця: одяг, шапка чи шарф опинились поза одягом/аксесуарами (спортзахист, іграшки, дорослий жіночий одяг тощо).
const fs = require("fs"), path = require("path");
const rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, "..", "_data", f), "utf8")); } catch (e) { return null; } };
const RUB = (rd("prom-rubricator.json") || {}).cats || {};
const OK_HEAD = /головні убори|шапк|шарф|дитячі аксесуари|аксесуари для волосся|рукавиц/i, OK_KIDS = /дитячий одяг та взуття|дитячі аксесуари|дитячий текстиль/i;
const NOT = /захисн|гоночн|наколінник|налокітник|фігурк|ляльк|одяг для ляль|пупс|funko|baby born|baby annabell|конструктор|гратаж|боді-арт|крос-боді|прорізувач|муфта|іграшк|набір для творч/i; // справжні захисні шоломи, іграшки, муфти — не одяг
// тип → [ознака в назві, що дозволено, куди повертати]
const T = [
  ["шапка", /(^|\s)(шапк|шапочк|шолом|балаклав|капор|панам|кепк|вушанк)/, OK_HEAD, (n) => (/жіноч|чоловіч(?!ок|к)|доросл/.test(n) ? 32710 : 32705)],
  ["рукавички", /(^|\s)(рукавич|рукавиц|мітенк)/, OK_HEAD, () => 36302],
  ["шарф", /(^|\s)(шарф|снуд|хомут|маніш)/, OK_HEAD, (n) => (/жіноч|чоловіч(?!ок|к)|доросл/.test(n) ? 32503 : 36306)],
  ["комплект у пологовий", /^дитячий комплект одягу$/, OK_KIDS, () => 31016],
  ["флісовий чоловічок", /флісов\S* чоловічок/, OK_KIDS, () => 31006],
  ["комбінезон", /(^|\s)комбінезон/, OK_KIDS, () => 31006],
  ["боді/чоловічок", /(^|\s)(боді|пісочник|чоловічок|ромпер)/, OK_KIDS, () => 31014],
  ["сукня", /(^|\s)(сукн|сарафан)/, OK_KIDS, () => 31110],
  ["піжама", /(^|\s)піжам/, OK_KIDS, () => 31113],
  ["пінетки", /(^|\s)пінетк/, OK_KIDS, () => 32203],
];
const norm = (s) => String(s || "").toLowerCase().replace(/[’`ʼ]/g, "'").split(/[«"(,:]/)[0].split(/\s(?:з|із|зі|до|для|та|і|в|у|на)\s/)[0].trim(); // лише сам товар: без моделі й без «з шапочкою»
function silly(name, cat) { // null — категорія прийнятна; інакше {type, to}
  const n = norm(name); if (!n || NOT.test(String(name))) return null;
  const p = (RUB[String(cat)] || {}).path; if (cat && !p) return null; // невідома категорія — не втручаємось
  if (cat && /(^|\s)комплект/.test(n) && /шапк|шапоч|шолом|хомут|шарф|снуд/i.test(String(name))) return OK_HEAD.test(p) || OK_KIDS.test(p) ? null : { type: "комплект із шапкою", to: 32705 };
  for (const [type, re, ok, to] of T) if (re.test(n)) { if (!cat || ok.test(p)) return null; return { type, to: to(String(name).toLowerCase()) }; }
  return null;
}
let LIVE = null;
function live(id) { if (!LIVE) { LIVE = {}; for (const r of ((rd("prom-cats.json") || {}).rows || [])) if (r[1] && r[4]) LIVE[String(r[1])] = String(r[4]); } return LIVE[String(id)] || null; }
// категорія для фіду: "123" — поставити, "" — прибрати (хай визначає Prom)
function forFeed(id, name) { const c = live(id); if (!c) { return /(^|\s)(шолом|балаклав)/.test(norm(name)) && !NOT.test(String(name)) ? "32705" : ""; } const s = silly(name, c); return s ? String(s.to) : c; }
module.exports = { silly, forFeed, live };
