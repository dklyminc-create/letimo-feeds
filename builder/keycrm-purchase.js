"use strict";
// Закупівельна ціна в KeyCRM: знайти товари з порожньою/нульовою «Ціною закупівлі» і заповнити.
// Джерело: накладні (точні цифри), інакше правило ціна ÷ 2 (власний бренд LETIMO і ChikiBoom — ÷ 2,1).
// MODE=dry — лише звіт; MODE=live — запис PUT /offers і повторне читання для перевірки.
// Також звіт по замовленнях, де в позиції закупівельна ціна 0.
const fs = require("fs");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const MODE = String(process.env.MODE || "dry").trim();
const ONLY = String(process.env.ONLY || "").trim(); // регулярка: обмежити запис (напр. Clibee)
const B = "https://openapi.keycrm.app/v1";
const H = { Authorization: "Bearer " + KEY, Accept: "application/json", "Content-Type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, url, body) {
  for (let a = 0; a < 5; a++) {
    const r = await fetch(B + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429) { await sleep(4000 * (a + 1)); continue; }
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
    return { status: r.status, body: j, raw: j ? "" : t.slice(0, 300) };
  }
  return { status: 429 };
}
// Точні закупки з накладних (Selfy №71819, №72619)
const INVOICE = [
  [/KA799/i, 681, "Clibee KA799-4, накл. Selfy №71819"],
  [/HA828/i, 782, "Clibee HA828-3, накл. Selfy №71819"],
  [/ABD0026/i, 678, "Apawwa ABD0026R, накл. Selfy №71819"],
  [/ABD0166/i, 828, "Apawwa ABD0166R, накл. Selfy №71819"],
  [/ABD0176/i, 828, "Apawwa ABD0176R, накл. Selfy №71819"],
  [/ABD5521/i, 748, "Apawwa ABD5521R, накл. Selfy №71819"],
  [/ABQ0771/i, 725, "Apawwa ABQ0771R, накл. Selfy №71819"],
  [/FD120/i, 287, "Apawwa FD120, накл. Selfy №71819"],
  [/XD\s*-?198|American Club/i, 924, "American Club XD 198, накл. Selfy №72619"],
];
function propose(o) {
  const s = o.sku + " " + o.name;
  for (const [re, v, why] of INVOICE) if (re.test(s)) return { v, why };
  const p = Number(o.price) || 0;
  if (!p) return null;
  if (/^LETIMO-|^CB-|ChikiBoom/i.test(s)) return { v: Math.round(p / 2.1), why: "ціна ÷ 2,1 (правило ×2,1)" };
  return { v: Math.round(p / 2), why: "ціна ÷ 2 (правило ×2)" };
}
(async () => {
  const out = { mode: MODE, at: new Date().toISOString() };
  const offers = [];
  let page = 1, last = 1;
  do {
    const r = await call("GET", "/offers?limit=50&include=product&page=" + page);
    const j = r.body || {}; last = j.last_page || 1;
    (j.data || []).forEach((o) => offers.push({ id: o.id, pid: o.product_id, sku: String(o.sku || ""), name: (o.product && o.product.name) || "", props: (o.properties || []).map((p) => p.value).join("/"), price: o.price, purchased_price: o.purchased_price, qty: o.quantity, reserve: o.in_reserve, cat: o.product && o.product.category_id }));
    page++;
  } while (page <= last);
  out.offers_total = offers.length;
  const zero = offers.filter((o) => !(Number(o.purchased_price) > 0));
  out.zero_total = zero.length;
  out.zero = zero.map((o) => ({ ...o, proposed: propose(o) }));
  const SHOW = new RegExp(process.env.SHOW || "KA799-4-PINK-24|MB-BAG|LETIMO-02[0-9]", "i");
  out.show = offers.filter((o) => SHOW.test(o.sku + " " + o.name));
  for (const id of String(process.env.ORDERS || "388,387,386,376").split(",").filter(Boolean)) {
    const r = await call("GET", "/order/" + id.trim() + "?include=products.offer,expenses");
    const x = r.body || {};
    (out.order_detail = out.order_detail || []).push({ id: x.id, source: x.source_id, status: x.status_id, total: x.grand_total, products: (x.products || []).map((it) => ({ sku: it.sku, name: it.name, price: it.price_sold || it.price, purchased_price: it.purchased_price, qty: it.quantity, offer: it.offer ? { id: it.offer.id, sku: it.offer.sku, purchased_price: it.offer.purchased_price, qty: it.offer.quantity } : null, keys: Object.keys(it).join(",") })), expenses: (x.expenses || []).map((e) => e.amount) });
  }
  // замовлення з позиціями без закупки
  const ord = [];
  for (let p = 1; p <= 40; p++) {
    const r = await call("GET", "/order?limit=50&page=" + p + "&include=products&sort=-id");
    const j = r.body || {};
    for (const x of j.data || []) for (const it of x.products || []) {
      if (!(Number(it.purchased_price) > 0)) ord.push({ order: x.id, source: x.source_id, status: x.status_id, created: x.created_at, sku: it.sku, name: it.name, qty: it.quantity, price: it.price_sold || it.price, purchased_price: it.purchased_price });
    }
    if (p >= (j.last_page || 1)) break;
  }
  out.orders_zero_total = ord.length;
  // правдоподібність закупки в каталозі
  out.suspicious = offers.filter((o) => Number(o.purchased_price) > 0 && Number(o.price) > 0 && (Number(o.purchased_price) >= Number(o.price) * 0.75 || Number(o.purchased_price) < Number(o.price) * 0.3)).map((o) => ({ id: o.id, sku: o.sku, name: o.name.slice(0, 60), price: o.price, purchased_price: o.purchased_price, qty: o.quantity === undefined ? o.qty : o.qty }));
  out.stats = { with_qty: offers.filter((o) => Number(o.qty) > 0).length, with_qty_zero_purchase: offers.filter((o) => Number(o.qty) > 0 && !(Number(o.purchased_price) > 0)).length };
  // відкриті замовлення з неприв'язаними позиціями
  const st = await call("GET", "/order/status?limit=50");
  const sn = {}; ((st.body && st.body.data) || []).forEach((x) => { sn[x.id] = { name: x.name, group: x.group_id }; });
  out.statuses = sn;
  const words = (t) => String(t || "").toLowerCase().replace(/[«»"'(),.]/g, " ").split(/\s+/).filter((w) => w.length > 3);
  const openUnlinked = [];
  for (let p = 1; p <= 4; p++) {
    const r = await call("GET", "/order?limit=50&page=" + p + "&include=products.offer&sort=-id");
    for (const x of ((r.body && r.body.data) || [])) {
      const g = (sn[x.status_id] || {}).group;
      if (g === 5 || g === 6 || /викон|скас|повер|відмов/i.test((sn[x.status_id] || {}).name || "")) continue;
      for (const it of x.products || []) {
        if (it.offer) continue;
        const w = words(it.name);
        const cand = offers.filter((o) => Number(o.qty) > 0).map((o) => ({ o, sc: words(o.name + " " + o.sku + " " + o.props).filter((t) => w.includes(t)).length })).filter((c) => c.sc >= 2).sort((a, b) => b.sc - a.sc).slice(0, 3).map((c) => c.o.id + " " + c.o.sku + " | " + c.o.name.slice(0, 50) + " | к-сть " + c.o.qty + " | sc " + c.sc);
        openUnlinked.push({ order: x.id, status: (sn[x.status_id] || {}).name, source: x.source_id, created: x.created_at, sku: it.sku, name: it.name, cand });
      }
    }
  }
  out.open_unlinked = openUnlinked;
  out.orders_zero = ord;
  if (MODE === "live") {
    const re = ONLY ? new RegExp(ONLY, "i") : null;
    const todo = out.zero.filter((o) => o.proposed && (!re || re.test(o.sku + " " + o.name)));
    out.write = [];
    for (let i = 0; i < todo.length; i += 25) {
      const chunk = todo.slice(i, i + 25);
      const r = await call("PUT", "/offers", { offers: chunk.map((o) => ({ id: o.id, sku: o.sku, purchased_price: o.proposed.v })) });
      out.write.push({ n: chunk.length, status: r.status, body: r.body ? JSON.stringify(r.body).slice(0, 300) : r.raw });
      await sleep(800);
    }
    // перевірка: перечитати
    const chk = [];
    const ids = new Set(todo.map((o) => o.id));
    page = 1; last = 1;
    do {
      const r = await call("GET", "/offers?limit=50&include=product&page=" + page);
      const j = r.body || {}; last = j.last_page || 1;
      (j.data || []).forEach((o) => { if (ids.has(o.id)) { const t = todo.find((x) => x.id === o.id); chk.push({ id: o.id, sku: o.sku, want: t.proposed.v, got: o.purchased_price, ok: Number(o.purchased_price) === t.proposed.v }); } });
      page++;
    } while (page <= last);
    out.verify = { total: chk.length, ok: chk.filter((x) => x.ok).length, bad: chk.filter((x) => !x.ok) };
  }
  fs.mkdirSync("_diag", { recursive: true });
  fs.writeFileSync("_diag/keycrm-purchase.json", JSON.stringify(out, null, 1));
  console.log("offers", out.offers_total, "zero", out.zero_total, "orders_zero", out.orders_zero_total, out.verify ? JSON.stringify(out.verify).slice(0, 300) : "");
})();
