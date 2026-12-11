"use strict";
// 11.12.2026 (Дмитро: «перевір повністю мій склад чи все на маркетплейсах продається»).
// Бере _data/keycrm-stock.yml (доступно = к-сть − резерв, з псевдонімами), експорт сайту і фіди з репозиторію.
// Для кожного артикула з доступним залишком > 0: є на сайті / в наявності? є у Prom, Rozetka, Kasta, Епіцентр і available="true"?
// Звіт → _diag/stock-audit.json і в лог (рядок AUDIT ...).
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const ROOT = path.join(__dirname, "..");
const SITE = "https://letimo.com.ua/content/export/9aec9cbbb7b577072f1ee03a1e75285a.xml";
const ALIAS = { "TV-VUSHANKA-MOL-5458": "TALVI-02403-84674", "TV-VUSHANKA-SVSIRYI-5458": "TALVI-02403-84964", "TV-MALIUK-NEBES-80100": "TALVI-03215-96834", "TV-MALIUK-MOL-80100": "TALVI-03215-83088", "TV-MALIUK-SVROZH-80100": "TALVI-03215-102923", "TV-TOTO-VESELKY-10080": "TALVI-04924-102309", "TV-04806-SBEZH-5052": "TALVI-04796-100737" };
function idx(t) {
  const byId = {}, byVc = {}, re = /<offer\b([^>]*)>([\s\S]*?)<\/offer>/g; let m;
  while ((m = re.exec(t))) {
    const id = (m[1].match(/\bid="(?:rzid_)?([^"]+)"/) || [])[1], av = (m[1].match(/available="(\w*)"/) || [])[1] || "?";
    const vc = (m[2].match(/<vendorCode>(?:<!\[CDATA\[)?\s*([^<\]\s]+)/) || [])[1];
    const nm = ((m[2].match(/<name_ua>(?:<!\[CDATA\[)?([^<\]]+)/) || m[2].match(/<name>(?:<!\[CDATA\[)?([^<\]]+)/) || [])[1] || "").slice(0, 70);
    if (id) byId[id] = { av, nm }; if (vc) byVc[vc] = { av, nm, id };
  }
  return { byId, byVc };
}
const drId = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9000000; return String(90000000 + h); };
(async () => {
  const y = fs.readFileSync(path.join(ROOT, "_data", "keycrm-stock.yml"), "utf8"), stock = {};
  y.replace(/<vendorCode>([^<]+)<\/vendorCode><quantity_in_stock>(-?\d+)/g, (a, k, q) => { stock[k.replace(/&amp;/g, "&")] = Number(q); return ""; });
  const site = idx(await (await fetch(SITE)).text());
  const rd = (f) => fs.readFileSync(path.join(ROOT, f));
  const F = { P: idx(zlib.gunzipSync(rd("prom.xml.gz")).toString("utf8")), R: idx(rd("rozetka.xml").toString("utf8")), K: idx(rd("kasta.xml").toString("utf8")), E: idx(rd("epicentr.xml").toString("utf8")) };
  const aliasTargets = new Set(Object.values(ALIAS));
  const rows = [];
  Object.keys(stock).forEach((k) => {
    if (aliasTargets.has(k)) return; // псевдонім — перевіряємо через KeyCRM-артикул
    if (/^\d{6,}$/.test(k) && stock["MB-" + k] !== undefined) return;
    const q = stock[k]; if (!(q > 0)) return;
    const vc = ALIAS[k] || (/^MB-\d{6,}$/.test(k) ? k.slice(3) : k), si = site.byVc[vc];
    const g = (X) => (X.byVc[vc] && X.byVc[vc].av) || (si && X.byId[si.id] && X.byId[si.id].av) || (X.byId[drId(vc)] && X.byId[drId(vc)].av) || (X.byId[vc] && X.byId[vc].av) || "—";
    const r = { k, q, nm: si ? si.nm : (F.P.byVc[vc] && F.P.byVc[vc].nm) || "", site: si ? si.av : "—", P: g(F.P), R: g(F.R), K: g(F.K), E: g(F.E) };
    if (["P", "R", "K", "E"].some((x) => r[x] !== "true")) rows.push(r);
  });
  const total = Object.keys(stock).filter((k) => stock[k] > 0).length;
  const out = { at: new Date().toISOString(), inStock: total, problems: rows.length, rows };
  fs.mkdirSync(path.join(ROOT, "_diag"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "_diag", "stock-audit.json"), JSON.stringify(out, null, 1));
  console.log("AUDIT " + JSON.stringify(out));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
