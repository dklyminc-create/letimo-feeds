"use strict";
// 20.12.2026: «картина бізнесу» LETIMO — залишки власного складу за собівартістю і продажі по місяцях (лише читання KeyCRM).
// Репозиторій публічний: результат НЕ пишеться в лог, а шифрується публічним ключем (PIC_PUBKEY) і віддається як артефакт.
const fs = require("fs"), crypto = require("crypto");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const PUB = String(process.env.PIC_PUBKEY || "").trim();
const B = "https://openapi.keycrm.app/v1";
const H = { Authorization: "Bearer " + KEY, Accept: "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  for (let a = 0; a < 5; a++) {
    const r = await fetch(B + url, { headers: H });
    if (r.status === 429) { await sleep(5000 * (a + 1)); continue; }
    const t = await r.text(); await sleep(1100);
    try { return JSON.parse(t); } catch (e) { return {}; }
  }
  return {};
}
(async () => {
  const out = { at: new Date().toISOString() };
  const src = await get("/order/source?limit=50"); out.sources = {}; for (const x of src.data || []) out.sources[x.id] = x.name;
  const sts = await get("/order/status?limit=50"); out.statuses = {}; for (const x of sts.data || []) out.statuses[x.id] = [x.name, x.group_id];
  const wh = await get("/warehouses?limit=50"); out.warehouses = (wh.data || []).map((w) => [w.id, w.name]);
  // залишки
  const offers = [];
  for (let p = 1; p <= 60; p++) {
    const j = await get("/offers?limit=50&include=product&page=" + p); const d = j.data || [];
    for (const o of d) offers.push({ sku: o.sku, name: (o.product && o.product.name) || "", q: +o.quantity || 0, res: +o.in_reserve || 0, price: +o.price || 0, cost: +o.purchased_price || 0 });
    if (!d.length || d.length < 50 || p >= (j.last_page || 1)) break;
  }
  out.offers = offers;
  // замовлення з 01.09.2026
  const since = Date.parse("2026-09-01T00:00:00+03:00"); const orders = [];
  for (let p = 1; p <= 60; p++) {
    const j = await get("/order?limit=50&page=" + p + "&include=products,tags&sort=-id"); const d = j.data || [];
    if (!d.length) break;
    for (const o of d) {
      const t = Date.parse(o.created_at); if (t < since) continue;
      orders.push({ id: o.id, day: o.created_at.slice(0, 10), src: o.source_id, st: o.status_id, g: o.status_group_id, total: +o.grand_total || 0,
        tags: (o.tags || []).map((x) => x.name).join("/"),
        items: (o.products || []).map((x) => [x.sku || "", (x.name || "").slice(0, 70), +x.quantity || 0, +x.price_sold || +x.price || 0, +x.purchased_price || 0]) });
    }
    if (d.every((o) => Date.parse(o.created_at) < since)) break;
  }
  out.orders = orders;
  const plain = Buffer.from(JSON.stringify(out));
  const k = crypto.randomBytes(32), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", k, iv); const enc = Buffer.concat([c.update(plain), c.final()]); const tag = c.getAuthTag();
  const ek = crypto.publicEncrypt({ key: PUB, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, k);
  fs.mkdirSync("out", { recursive: true });
  fs.writeFileSync("out/pic.bin", Buffer.concat([Buffer.from([ek.length >> 8, ek.length & 255]), ek, iv, tag, enc]));
  console.log("ok offers=" + offers.length + " orders=" + orders.length);
})().catch((e) => { console.log("ERR " + e.message); process.exit(1); });
