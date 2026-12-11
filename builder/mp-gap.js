"use strict";
// 11.12.2026 (Дмитро: «комплексно проаналізуй дири по кожному маркетплейсу»).
// Товари сайту в наявності (експорт Horoshop) → чи є й «в наявності» у фідах Prom / Rozetka / Kasta / Епіцентр.
// Групування відсутніх: бренд × категорія сайту. Лише читання. Звіт → лог (рядок GAP ...).
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const ROOT = path.join(__dirname, "..");
const SITE = "https://letimo.com.ua/content/export/9aec9cbbb7b577072f1ee03a1e75285a.xml";
const drId = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9000000; return String(90000000 + h); };
function idx(t) {
  const byId = {}, byVc = {}, re = /<offer\b([^>]*)>([\s\S]*?)<\/offer>/g; let m;
  while ((m = re.exec(t))) {
    const id = (m[1].match(/\bid="(?:rzid_)?([^"]+)"/) || [])[1], av = /available="true"/.test(m[1]);
    const vc = (m[2].match(/<vendorCode>(?:<!\[CDATA\[)?\s*([^<\]\s]+)/) || [])[1];
    if (id) byId[id] = av; if (vc) byVc[vc] = av;
  }
  return { byId, byVc };
}
(async () => {
  const st = await (await fetch(SITE)).text();
  const cats = {}; st.replace(/<category id="(\d+)"(?:\s+parentId="(\d+)")?[^>]*>([^<]*)<\/category>/g, (a, id, p, n) => { cats[id] = { n: n.trim(), p }; return ""; });
  const root = (c) => { let x = c, g = 0; while (cats[x] && cats[x].p && g++ < 5) x = cats[x].p; return cats[x] ? cats[x].n : c; };
  const rd = (f) => fs.readFileSync(path.join(ROOT, f));
  const F = { prom: idx(zlib.gunzipSync(rd("prom.xml.gz")).toString("utf8")), rozetka: idx(rd("rozetka.xml").toString("utf8")), kasta: idx(rd("kasta.xml").toString("utf8")), epicentr: idx(rd("epicentr.xml").toString("utf8")) };
  const out = { at: new Date().toISOString(), site: { total: 0, avail: 0 }, mp: {} };
  Object.keys(F).forEach((k) => (out.mp[k] = { ok: 0, off: 0, miss: 0, byBrand: {}, byCat: {}, ex: {} }));
  const re = /<offer\b([^>]*)>([\s\S]*?)<\/offer>/g; let m;
  while ((m = re.exec(st))) {
    out.site.total++;
    if (!/available="true"/.test(m[1])) continue;
    out.site.avail++;
    const id = (m[1].match(/\bid="([^"]+)"/) || [])[1], b = m[2];
    const vc = (b.match(/<vendorCode>(?:<!\[CDATA\[)?\s*([^<\]\s]+)/) || [])[1] || "";
    const brand = ((b.match(/<vendor>(?:<!\[CDATA\[)?\s*([^<\]]*)/) || [])[1] || "—").trim();
    const cat = (b.match(/<categoryId>(\d+)/) || [])[1] || "", cn = (cats[cat] ? cats[cat].n : cat), rn = root(cat);
    const nm = ((b.match(/<name_ua>(?:<!\[CDATA\[)?([^<\]]+)/) || [])[1] || "").slice(0, 70);
    Object.keys(F).forEach((k) => {
      const X = F[k];
      let v = (k === "prom" || k === "epicentr") ? (X.byVc[vc] !== undefined ? X.byVc[vc] : X.byId[vc]) : undefined;
      if (v === undefined) v = X.byId[id]; if (v === undefined && /^DR-/.test(vc)) v = X.byId[drId(vc)];
      const R = out.mp[k];
      if (v === true) { R.ok++; return; }
      if (v === false) R.off++; else R.miss++;
      const key = (v === false ? "немає в наявності у фіді" : "відсутній у фіді");
      const bk = brand, ck = rn + " / " + cn;
      R.byBrand[bk] = (R.byBrand[bk] || 0) + 1; R.byCat[ck] = (R.byCat[ck] || 0) + 1;
      const ek = bk + " | " + ck + " | " + key; R.ex[ek] = R.ex[ek] || { n: 0, s: [] }; R.ex[ek].n++; if (R.ex[ek].s.length < 2) R.ex[ek].s.push(vc + " " + nm);
    });
  }
  Object.keys(out.mp).forEach((k) => {
    const R = out.mp[k];
    const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
    R.byBrand = top(R.byBrand, 25); R.byCat = top(R.byCat, 30);
    R.ex = Object.entries(R.ex).sort((a, b) => b[1].n - a[1].n).slice(0, 40).map(([k2, v]) => [k2, v.n, v.s]);
  });
  fs.mkdirSync(path.join(ROOT, "_diag"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "_diag", "mp-gap.json"), JSON.stringify(out, null, 1));
  console.log("GAP " + JSON.stringify(out));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
