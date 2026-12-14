"use strict";
// 14.12.2026 (Дмитро: «так, тільки треба знати напевне, щоб значення, які ти заповнив, Розетка змогла прийняти»).
// Після збірки rozetka.xml дописує фільтри Rozetka: Сезон, Зріст, Дитячий вік, Стать / Стать дитини, Вид тканини, Матеріал.
// Значення беруться ТІЛЬКИ з довідника категорії Rozetka (_data/rz-dict.json, зберігає rz-dict-dump.js)
// і пишуться з paramid + valueid — тоді Rozetka прив'язує їх напевно, без ручного зіставлення.
// Чого немає в довіднику категорії — не пишемо. Чужі (вже прив'язані) параметри не чіпаємо,
// крім однойменних з невалідним значенням (напр. Сезон «Весна/Осінь») — їх замінюємо на значення з довідника.
// DRY_RUN=1 — лише звіт.
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const RZ = path.join(ROOT, "rozetka.xml");
const DICT = path.join(ROOT, "_data", "rz-dict.json");
const DRY = process.env.DRY_RUN === "1";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unx = (s) => String(s || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
const low = (s) => String(s || "").toLowerCase().replace(/ʼ|’|`/g, "'");

function main() {
  if (!fs.existsSync(DICT) || !fs.existsSync(RZ)) { console.log("RZE пропуск: немає довідника або фіду"); return; }
  const dict = JSON.parse(fs.readFileSync(DICT, "utf8"));
  let x = fs.readFileSync(RZ, "utf8");
  const rzOf = {}; for (const m of x.matchAll(/<category id="(\d+)"[^>]*rz_id="(\d+)"/g)) rzOf[m[1]] = m[2];
  const stat = {}; const bump = (k) => (stat[k] = (stat[k] || 0) + 1);

  // значення довідника за назвою (без урахування регістру)
  const pick = (opt, val) => { if (!opt || val == null) return null; const v = low(val); for (const [n, id] of Object.entries(opt.vals)) if (low(n) === v) return { n, id }; return null; };

  const ageByHeight = (h) => h <= 50 ? ["Від народження", "1 місяць"] : h <= 56 ? ["1 місяць"] : h <= 62 ? ["3 місяці"] : h <= 68 ? ["6 місяців"] : h <= 74 ? ["9 місяців"]
    : h <= 80 ? ["1 рік"] : h <= 86 ? ["1.5 року"] : h <= 92 ? ["2 роки"] : h <= 98 ? ["3 роки"] : h <= 104 ? ["4 роки"] : h <= 110 ? ["5 років"] : h <= 116 ? ["6 років"]
    : h <= 122 ? ["7 років"] : h <= 128 ? ["8 років"] : h <= 134 ? ["9 років"] : h <= 140 ? ["10 років"] : [];
  const ageByHead = (c) => c <= 36 ? ["1 місяць"] : c <= 38 ? ["3 місяці"] : c <= 40 ? ["6 місяців"] : c <= 43 ? ["9 місяців"] : c <= 45 ? ["1 рік"] : c <= 47 ? ["1.5 року"]
    : c <= 49 ? ["2 роки"] : c <= 51 ? ["3 роки"] : c <= 53 ? ["5 років"] : c <= 55 ? ["8 років"] : [];
  const SEASON = [[/весна\s*\/\s*ос|демі|деми|демисез/i, "Демісезонний"], [/^лі?ето$|^літо$|літн|летн/i, "Літній"], [/^зима$|зимов|зимн/i, "Зимовий"]];
  const seasonFromText = (t) => /зимов|зимн|утеплен|на флісі|на хутрі|пухов|термо|овчин|синтепон|ізософт|холлофайбер/i.test(t) ? "Зимовий"
    : /демісез|демисез|демі\b/i.test(t) ? "Демісезонний" : /літн|летн|панам/i.test(t) ? "Літній" : null;
  const FABRIC = { "хлопок": "Бавовна", "бавовна": "Бавовна", "плащевка": "Плащівка", "вязання": "В'язка", "в'язання": "В'язка", "лен": "Льон", "хутро": "Штучне хутро",
    "трехнитка з начосом": "Тринитка начісна", "трьохнитка з начосом": "Тринитка начісна", "тринитка з начосом": "Тринитка начісна" };

  let changed = 0;
  x = x.replace(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, (whole, attrs, body) => {
    const cat = (body.match(/<categoryId>(\d+)/) || [])[1]; const g = dict[rzOf[cat]]; if (!g) return whole;
    const params = {}, bound = {}; for (const m of body.matchAll(/<param name="([^"]+)"([^>]*)>([\s\S]*?)<\/param>/g)) { params[m[1].trim()] = unx(m[3]); if (/paramid=/.test(m[2])) bound[m[1].trim()] = 1; }
    const name = unx((body.match(/<name_ua>([\s\S]*?)<\/name_ua>/) || [])[1]) + " " + unx((body.match(/<name>([\s\S]*?)<\/name>/) || [])[1]);
    const adds = []; const repl = [];
    const want = (fname, candidates) => {
      const opt = g[fname]; if (!opt || opt.filter === "disable") return;
      if (bound[fname]) return; // вже прив'язано через paramid (напр. Зріст для групування) — не чіпаємо
      const cur = params[fname];
      if (cur != null && pick(opt, cur)) return; // вже валідне значення
      for (const c of candidates) { const v = pick(opt, c); if (v) { (cur != null ? repl : adds).push({ fname, opt, v }); bump(fname + (cur != null ? " (замінено)" : "")); return; } }
    };
    // Сезон
    { let s = null; const cur = params["Сезон"]; if (cur) for (const [re, v] of SEASON) if (re.test(cur)) { s = v; break; }
      if (!s) s = seasonFromText(name); if (s) want("Сезон", [s]); }
    // Зріст і Дитячий вік
    const size = params["Розмір"] || ""; const hm = g["Окружність голови"] ? null : size.match(/^(\d{2,3})(?:\s*[–-]\s*\d{2,3})?\s*(?:см)?$/i); const h = hm && +hm[1] >= 44 && +hm[1] <= 170 ? +hm[1] : null;
    if (h) want("Зріст", [String(h)]);
    if (g["Окружність голови"]) { const head = (params["Окружність голови"] || size).match(/\d{2}/); if (head) { const ag = ageByHead(+head[0]); want("Дитячий вік", ag); want("Вік", ag); } }
    else if (h) { const ag = ageByHeight(h); want("Дитячий вік", ag); want("Вік", ag); }
    // Стать
    { const t = low((params["Стать"] || "") + " " + name); const girl = /дівч|девоч/.test(t), boy = /хлопч|мальч/.test(t);
      if (girl !== boy) { want("Стать", [girl ? "Для дівчаток" : "Для хлопчиків"]); want("Стать дитини", [girl ? "Дівчинка" : "Хлопчик"]); } }
    // Вид тканини / Матеріал
    { const tt = low(params["Тип тканини"] || ""); const sk = low(params["Склад"] || "");
      const cands = []; if (tt) cands.push(FABRIC[tt] || params["Тип тканини"]);
      if (/^(100%\s*бавовна|бавовна\s*100%)$/.test(sk)) cands.push("Бавовна");
      if (cands.length) { want("Вид тканини", cands); want("Матеріал", cands); } }
    if (!adds.length && !repl.length) return whole;
    changed++;
    let nb = body;
    for (const r of repl) nb = nb.replace(new RegExp('<param name="' + r.fname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '"[^>]*>[\\s\\S]*?<\\/param>'), `<param name="${esc(r.fname)}" paramid="${r.opt.id}" valueid="${r.v.id}">${esc(r.v.n)}</param>`);
    const ins = adds.map((a) => `<param name="${esc(a.fname)}" paramid="${a.opt.id}" valueid="${a.v.id}">${esc(a.v.n)}</param>`).join("\n");
    nb = nb.replace(/\s*$/, "\n" + ins + "\n");
    return `<offer${attrs}>${nb}</offer>`;
  });
  console.log("RZE товарів змінено: " + changed + " | " + JSON.stringify(stat));
  if (!DRY) fs.writeFileSync(RZ, x);
}
main();
