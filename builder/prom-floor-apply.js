"use strict";
// 19.12.2026: застосування «дна» ціни (затверджена формула) до фіду Prom. Лише ПІДНІМАЄ ціну до дна; ручні ціни (PROM_OVERRIDES) у _data/prom-floor.json не потрапляють.
// Дно рахує builder/prom-floor.js; які постачальники застосовуються — _data/prom-floor-scope.txt (через кому: KeyCRM, сайт÷2, MagBaby, Kiddisvit).
const fs = require("fs"), path = require("path");
let F = null, SCOPE = null, SET = null;
function load() {
  if (F) return;
  try { F = JSON.parse(fs.readFileSync(path.join(__dirname, "../_data/prom-floor.json"), "utf8")).all || {}; } catch (e) { F = {}; }
  try { SET = JSON.parse(fs.readFileSync(path.join(__dirname, "../_data/prom-price-set.json"), "utf8")); delete SET._note; } catch (e) { SET = {}; }
  try { SCOPE = new Set(fs.readFileSync(path.join(__dirname, "../_data/prom-floor-scope.txt"), "utf8").split(",").map((s) => s.trim()).filter(Boolean)); } catch (e) { SCOPE = new Set(); }
}
let stat = { up: 0 };
function fix(xml) {
  load(); stat = { up: 0 };
  const out = xml.replace(/<offer\b[^>]*>[\s\S]*?<\/offer>/g, (o) => {
    const a = (o.match(/<vendorCode>(?:<!\[CDATA\[)?([^<\]]+)/) || [])[1]; if (!a) return o;
    const art = a.trim();
    const e = F[art]; const fl = e && SCOPE.has(e[1]) ? e[0] : 0;
    // 19.12.2026: ручна ціна за аналізом конкурентів (_data/prom-price-set.json) — може і знижувати, але ніколи нижче дна
    const sk = SET[art] != null ? art : Object.keys(SET).find((k) => art.startsWith(k + "-"));
    const p = Number((o.match(/<price>([\d.]+)<\/price>/) || [])[1]); if (!p) return o;
    let target = p;
    if (sk) { target = Math.max(Math.min(SET[sk], p), fl); stat.set = (stat.set || 0) + 1; } // 20.12.2026: ринкова ціна лише знижує, ніколи не піднімає
    else if (fl && p < fl) { target = fl; stat.up++; }
    if (target === p) return o;
    let r = o.replace(/<price>[\d.]+<\/price>/, "<price>" + target + "</price>");
    const op = Number((r.match(/<oldprice>([\d.]+)<\/oldprice>/) || [])[1]); if (op && op <= target) r = r.replace(/<oldprice>[^<]*<\/oldprice>\s*/, "");
    // 20.12.2026 (Дмитро): знижка ринкової ціни — чесна, тому показуємо перекреслену: стара ціна = ціна, що реально стояла до знижки.
    if (sk && target < p) {
      const cur = Number((r.match(/<oldprice>([\d.]+)<\/oldprice>/) || [])[1]);
      if (!cur || cur < p) { r = /<oldprice>/.test(r) ? r.replace(/<oldprice>[^<]*<\/oldprice>/, "<oldprice>" + p + "</oldprice>") : r.replace(/(<price>[\d.]+<\/price>)/, "$1<oldprice>" + p + "</oldprice>"); }
      stat.old = (stat.old || 0) + 1;
    }
    return r;
  });
  console.log("prom-floor-apply: піднято до дна " + stat.up + ", ручних цін " + (stat.set || 0) + ", перекреслених " + (stat.old || 0) + " (обсяг: " + [...SCOPE].join(", ") + ")");
  return out;
}
module.exports = { fix };
