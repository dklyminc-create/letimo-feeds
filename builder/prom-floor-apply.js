"use strict";
// 19.12.2026: застосування «дна» ціни (затверджена формула) до фіду Prom. Лише ПІДНІМАЄ ціну до дна; ручні ціни (PROM_OVERRIDES) у _data/prom-floor.json не потрапляють.
// Дно рахує builder/prom-floor.js; які постачальники застосовуються — _data/prom-floor-scope.txt (через кому: KeyCRM, сайт÷2, MagBaby, Kiddisvit).
const fs = require("fs"), path = require("path");
let F = null, SCOPE = null;
function load() {
  if (F) return;
  try { F = JSON.parse(fs.readFileSync(path.join(__dirname, "../_data/prom-floor.json"), "utf8")).all || {}; } catch (e) { F = {}; }
  try { SCOPE = new Set(fs.readFileSync(path.join(__dirname, "../_data/prom-floor-scope.txt"), "utf8").split(",").map((s) => s.trim()).filter(Boolean)); } catch (e) { SCOPE = new Set(); }
}
let stat = { up: 0 };
function fix(xml) {
  load(); stat = { up: 0 };
  const out = xml.replace(/<offer\b[^>]*>[\s\S]*?<\/offer>/g, (o) => {
    const a = (o.match(/<vendorCode>(?:<!\[CDATA\[)?([^<\]]+)/) || [])[1]; if (!a) return o;
    const e = F[a.trim()]; if (!e || !SCOPE.has(e[1])) return o;
    const p = Number((o.match(/<price>([\d.]+)<\/price>/) || [])[1]); if (!p || p >= e[0]) return o;
    stat.up++;
    let r = o.replace(/<price>[\d.]+<\/price>/, "<price>" + e[0] + "</price>");
    const op = Number((r.match(/<oldprice>([\d.]+)<\/oldprice>/) || [])[1]); if (op && op <= e[0]) r = r.replace(/<oldprice>[^<]*<\/oldprice>\s*/, "");
    return r;
  });
  console.log("prom-floor-apply: піднято до дна " + stat.up + " (обсяг: " + [...SCOPE].join(", ") + ")");
  return out;
}
module.exports = { fix };
