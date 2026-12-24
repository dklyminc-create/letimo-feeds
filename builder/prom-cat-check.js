"use strict";
// Щоденна звірка «тип товару з назви ↔ категорія Prom» (16.12.2026, Дмитро: «ти ж перевіряєш категорії щодня — де збій?»).
// Старі перевірки дивились лише товари, яким Prom ЗМІНИВ категорію, і лише «дитяче в дорослому» — кардиган у «Розпашонках»
// і гольфи в «Розпашонках» пропускали. Тут — УСІ товари кабінету (_data/prom-cats.json з Prom API) за правилами типу.
// Вихід: _data/prom-cat-issues.json {clear:[...], review:[...]}; clear — однозначна цільова категорія, review — потрібне рішення.
// Винятки (свідомі рішення Дмитра): _data/prom-cat-ok.json {"sku": "коментар"}.
const fs = require("fs");
const zlib = require("zlib");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const D = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "prom-cats.json"), "utf8"));
let OK = {}; try { OK = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "prom-cat-ok.json"), "utf8")); } catch (e) {}
const xml = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "prom.xml.gz"))).toString("utf8");
const G = {}; // offer id → стать
for (const m of xml.matchAll(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g)) {
  const id = (m[1].match(/\bid="([^"]+)"/) || [])[1];
  G[id] = (m[2].match(/<param name="Стать">([^<]*)/) || [])[1] || "";
}
const P = "^(?:(?:дитяч|бавовнян|теплий|тепла|теплі|в.язан|флісов|плюшев|трикотажн|утеплен|велюров|мусліновий|зимов|демісезонн|стьобан|хутрян|літн|святков)\\S* )*";
const RULES = [
  { t: "комбінезон", re: P + "комбінезон", ok: [31006, 31101, 31121], to: () => 31006 },
  { t: "кофта/светр", re: P + "(кардиган|кофт|светр|гольф|світшот|худі|джемпер|толстовк)", ok: [31106, 31122],
    to: (g, n) => (/дівчин/.test(n) || g === "Для дівчаток") ? 31106 : (/хлопч/.test(n) || g === "Для хлопчиків") ? 31122 : null },
  { t: "комплект з футболкою", re: P + "(комплект|костюм)[^,]*футболк", ok: [31016, 31103, 3111702, 3110506], to: () => 31016 },
  { t: "сукня", re: P + "(сукн|сарафан|плаття)", ok: [31110, 282613], to: () => 31110 },
  // 24.12.2026 (Дмитро): флісовий чоловічок (James, MagBaby) — утеплювальний шар на блискавці під комбінезон, не боді → «Комбінезони для малюків»
  { t: "флісовий чоловічок", re: P + "флісов\\S* чоловічок|^флісовий чоловічок", ok: [31006], to: () => 31006 },
  { t: "боді/пісочник/чоловічок", re: P + "(боді|пісочник|чоловічок|ромпер)", ok: [31014], to: () => 31014 },
  { t: "піжама", re: P + "піжам", ok: [31113], to: () => 31113 },
  { t: "рукавички", re: P + "(рукавич|рукавиц|мітенк)", ok: [36302, 36304], to: () => 36302 },
  { t: "шапка", re: P + "(шапк|шолом|капор|панам|кепк|берет|балаклав)", ok: [32705, 32710, 36304], to: (g, n) => /жіноч|чоловіч|для жінок/.test(n) ? 32710 : 32705 },
  { t: "шарф/снуд", re: P + "(шарф|снуд|хомут|маніш)", ok: [36306, 32503, 36304], to: (g, n) => /жіноч|чоловіч|для жінок/.test(n) ? 32503 : 36306 },
  { t: "пінетки", re: P + "пінетк", ok: [32203], to: () => 32203 },
];
const guard = require("./prom-cat-guard"); let accepted = 0;
const clear = [], review = [], seen = new Set();
for (const r of D.rows) {
  const [id, ext, sku, name, cat, cap] = r;
  const n = String(name || "").toLowerCase().replace(/[’`]/g, "'").trim();
  for (const R of RULES) {
    if (!new RegExp(R.re).test(n)) continue;
    if (R.ok.includes(cat) || OK[sku]) break;
    // 24.12.2026 (Дмитро): Prom визначає категорії сам; правимо лише явні дурниці (шапка-шолом у велошоломах тощо)
    if (!guard.silly(name, cat)) { accepted++; break; }
    const to = R.to(G[ext] || "", n);
    const it = { id, ext, sku, name: String(name).slice(0, 90), type: R.t, cat, cap, to };
    (to ? clear : review).push(it);
    break;
  }
}
for (const r of D.rows) { const [id, ext, sku, name, cat, cap] = r; if (OK[sku] || clear.concat(review).some((q) => q.id === id)) continue; const s = guard.silly(name, cat); if (s) clear.push({ id, ext, sku, name: String(name).slice(0, 90), type: s.type, cat, cap, to: s.to }); }
const out = { at: new Date().toISOString(), src: D.at, total: D.rows.length, clear, review };
fs.writeFileSync(path.join(ROOT, "_data", "prom-cat-issues.json"), JSON.stringify(out, null, 1));
const by = (a) => Object.entries(a.reduce((o, x) => { const k = x.type + " у «" + x.cap + "»" + (x.to ? " → " + x.to : ""); o[k] = (o[k] || 0) + 1; return o; }, {})).map(([k, v]) => k + ": " + v).join("; ");
console.log("PCC: товарів " + D.rows.length + "; прийнято вибір Prom " + accepted + "; однозначних помилок " + clear.length + (clear.length ? " (" + by(clear) + ")" : "") + "; на рішення " + review.length + (review.length ? " (" + by(review) + ")" : ""));
