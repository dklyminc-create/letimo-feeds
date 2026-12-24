"use strict";
// 24.12.2026: Rozetka і Kasta отримували кількість 1 для всього власного складу (STOCK_QTY = 1), хоча на складі 3–5 шт.
// Після кожного продажу модель зникала з наявності, а двох однакових замовити не можна було. Для бренду LETIMO передаємо реальний залишок KeyCRM.
const fs = require("fs"), path = require("path"); const D = path.join(__dirname, "..", "_data");
let Q = null, IDM = null;
function load() { if (Q) return; Q = {}; try { fs.readFileSync(path.join(D, "keycrm-stock.yml"), "utf8").replace(/<vendorCode>([^<]+)<\/vendorCode><quantity_in_stock>(-?\d+)/g, (a, k, q) => { Q[k.replace(/&amp;/g, "&")] = Number(q); return ""; }); } catch (e) {} try { IDM = JSON.parse(fs.readFileSync(path.join(D, "site-idmap.json"), "utf8")); } catch (e) { IDM = {}; } }
function fix(name, xml) {
  if (!/rozetka|kasta/i.test(name)) return xml; load(); let n = 0;
  const out = xml.replace(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, (o, at, b) => {
    if (!/available="true"/.test(at) || !/<vendor>(?:<!\[CDATA\[)?\s*LETIMO/.test(b)) return o;
    const q = Q[IDM[(at.match(/\bid="([^"]+)"/) || [])[1]]]; if (!(q > 1)) return o; // 0 і 1 лишаємо як є — наявність визначає основний код
    return o.replace(/<stock_quantity>\d+<\/stock_quantity>/, () => { n++; return "<stock_quantity>" + q + "</stock_quantity>"; });
  });
  console.log("own-qty " + name + ": LETIMO з реальним залишком " + n); return out;
}
module.exports = { fix };
