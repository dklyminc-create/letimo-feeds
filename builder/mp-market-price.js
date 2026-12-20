"use strict";
// 20.12.2026 (Дмитро): власний склад у ціну ринку і на інших маркетплейсах — Rozetka, Kasta, Епіцентр.
// Ринкова ціна — та сама, що визначена аналізом конкурентів для Prom (_data/prom-price-set.json),
// але дно рахується з комісією кожного майданчика: закупка + 100 грн чистими.
//   Rozetka: комісія 24,5% + переказ 20 грн + 2%;  Kasta: 22% і постійна знижка 5% на власний склад;  Епіцентр: 15%, мінімум 400 грн.
// Лише ЗНИЖУЄ ціну (ніколи не піднімає). Знижка чесна — стара ціна (реальна до знижки) іде в price_old (Rozetka/Kasta показують її перекресленою).
const fs = require("fs"), path = require("path");
let SET = null, F = null, IDM = null;
function load() {
  if (SET) return;
  const rd = (p, d) => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, "..", p), "utf8")); } catch (e) { return d; } };
  SET = rd("_data/prom-price-set.json", {}); delete SET._note;
  F = rd("_data/prom-floor.json", {}).all || {};
  IDM = rd("_data/site-idmap.json", {});
  Object.assign(IDM, (rd("_data/mp-idmap-extra.json", {}).map) || {}); // 20.12.2026: дроп ДоРечі (Еклер/Зефір 1695)
}
const FLOOR = {
  rozetka: (c) => (c + 100 + 20) / (1 - 0.245 - 0.02),
  kasta: (c) => (c + 100) / ((1 - 0.22) * 0.95),
  epicentr: (c) => Math.max(400, (c + 100) / (1 - 0.15)),
};
function fix(name, xml) {
  const mp = /rozetka/i.test(name) ? "rozetka" : /kasta/i.test(name) ? "kasta" : /epicentr/i.test(name) ? "epicentr" : null;
  if (!mp) return xml;
  load();
  const st = { low: 0, noMap: 0 };
  const out = xml.replace(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, (o, attrs, body) => {
    const id = (attrs.match(/\bid="([^"]+)"/) || [])[1]; if (!id) return o;
    const art = mp === "epicentr" ? id : IDM[id];
    if (!art) { st.noMap++; return o; }
    const sk = SET[art] != null ? art : Object.keys(SET).find((k) => art.startsWith(k + "-")); if (!sk) return o;
    const f = F[art]; const cost = f && f[2]; if (!(cost > 0)) return o;
    const cur = Number((body.match(/<price>([\d.]+)<\/price>/) || [])[1]); if (!cur) return o;
    const target = Math.ceil(Math.max(SET[sk], FLOOR[mp](cost)));
    if (target >= cur) return o;
    st.low++;
    let r = o.replace(/<price>[\d.]+<\/price>/, "<price>" + target + "</price>");
    if (mp !== "epicentr") {
      const op = Number((r.match(/<price_old>([\d.]+)<\/price_old>/) || [])[1]);
      const old = Math.max(op || 0, cur);
      r = /<price_old>/.test(r) ? r.replace(/<price_old>[^<]*<\/price_old>/, "<price_old>" + old + "</price_old>") : r.replace(/(<price>[\d.]+<\/price>)/, "$1<price_old>" + old + "</price_old>");
    }
    return r;
  });
  console.log("mp-market-price " + mp + ": знижено до ринку " + st.low + (st.noMap ? ", без артикулу " + st.noMap : ""));
  return out;
}
module.exports = { fix };
