"use strict";
// 29.12.2026 (Дмитро): постачальник у відпустці — усе, чого немає на НАШОМУ складі (KeyCRM), «немає в наявності» в усіх фідах.
// Дати — _data/supplier-pause.json (включно, за Києвом). Після дати правило саме перестає діяти.
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const ROOT = path.join(__dirname, ".."), D = path.join(ROOT, "_data");
const J = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(D, f), "utf8")); } catch (e) { return d; } };
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Kyiv" });
const active = (k) => { const u = (J("supplier-pause.json", { until: {} }).until || {})[k]; return !!u && today() <= u; };
const any = () => ["dorechi", "talvi", "kiddisvit"].filter(active);
const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
let OWN = null, IDS = null, KD = null;
// Власний склад: артикул → доступно. null — KeyCRM не прочитано
function own() {
  if (OWN) return OWN;
  let x; try { x = fs.readFileSync(path.join(D, "keycrm-stock.yml"), "utf8"); } catch (e) { return null; }
  const m = new Map(); x.replace(/<vendorCode>([^<]+)<\/vendorCode><quantity_in_stock>(-?\d+)/g, (a, k, q) => { k = norm(k.replace(/&amp;/g, "&")); m.set(k, Math.max(m.get(k) || 0, Number(q) || 0)); return ""; });
  return m.size > 100 ? (OWN = m) : null;
}
const val = (o, t) => ((o.match(new RegExp("<" + t + "\\b[^>]*>(?:<!\\[CDATA\\[)?\\s*([^<\\]]*)")) || [])[1] || "").trim();
// id офера → артикул (Rozetka/Kasta артикула не мають)
function ids() {
  if (IDS) return IDS; IDS = Object.assign({}, J("site-idmap.json", {}), (J("mp-idmap-extra.json", {}).map || {}));
  try { zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "prom.xml.gz"))).toString("utf8").replace(/<offer\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/offer>/g, (a, i, b) => { const v = val(b, "vendorCode"); if (v) IDS[i] = v; return ""; }); } catch (e) {}
  return IDS;
}
function supplier(vendor, art, cat) {
  if (/^ДоРечі$/i.test(vendor) || /^DR-/.test(art)) return "dorechi";
  if (/^Talvi$/i.test(vendor) || /^(TALVI|TV)-/.test(art)) return "talvi";
  if (/^11[78]\d/.test(cat) && +cat.slice(0, 4) >= 1170 && +cat.slice(0, 4) <= 1181) return "kiddisvit";
  return null;
}
function fix(name, xml) {
  const on = any(); if (!on.length || !/^(prom|rozetka|kasta|epicentr)[\w-]*\.xml(\.gz)?$/i.test(name)) return xml;
  const O = own(); if (!O) throw new Error("supplier-pause: немає залишків KeyCRM — фід " + name + " не публікую");
  const epi = /^epicentr/i.test(name), I = epi ? null : ids(); if (epi && !KD) KD = J("kd-prices.json", { q: {} }).q || {};
  const st = {};
  const out = xml.replace(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, (o, at, b) => {
    const id = (at.match(/\bid="([^"]+)"/) || [])[1] || "", art = val(b, "vendorCode") || (epi ? id : I[id] || I[id.replace(/^98/, "")]) || ""; // «98…» — картки-двійники Rozetka («Монно»)
    let s = supplier(val(b, "vendor"), art, epi ? "" : val(b, "categoryId")); if (!s && epi && KD[id] !== undefined) s = "kiddisvit";
    if (!s || !on.includes(s)) return o;
    const S = st[s] = st[s] || { off: 0, own: 0, was0: 0, noArt: 0 }; if (!art) S.noArt++;
    const q = O.get(norm(art)) || 0, was = /available="true"/.test(at);
    if (q > 0) { S.own++; return was ? o.replace(/<(quantity_in_stock|stock_quantity)>\d+<\/\1>/g, (a, t) => "<" + t + ">" + q + "</" + t + ">") : o; }
    if (was) S.off++; else S.was0++;
    let a2 = /\savailable="/.test(at) ? at.replace(/\savailable="[^"]*"/, ' available="false"') : at + ' available="false"'; a2 = a2.replace(/\sin_stock="[^"]*"/, "");
    return "<offer" + a2 + ">" + b.replace(/<(quantity_in_stock|stock_quantity)>[^<]*<\/\1>/g, "<$1>0</$1>") + "</offer>";
  });
  console.log("supplier-pause " + name + ": " + JSON.stringify(st)); return out;
}
module.exports = { fix, active, any, own, norm, supplier, val, today };
