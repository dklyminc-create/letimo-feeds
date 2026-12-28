"use strict";
// 28.12.2026: стан карток трусиків TR5 на Rozetka, Епіцентрі, Prom (лише читання), результат — у журналі
const S = (o, n) => JSON.stringify(o).slice(0, n || 500), IDS = ["9900011", "9900012", "9900013", "9900014", "9900015"], sl = (ms) => new Promise((r) => setTimeout(r, ms));
async function g(u, H) { try { const r = await fetch(u, { headers: H }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = { raw: t.slice(0, 120) }; } return { s: r.status, j }; } catch (e) { return { s: 0, j: { e: e.message } }; } }
(async () => {
  let tok = process.env.ROZETKA_API_TOKEN;
  if (!tok) { const r = await fetch("https://api-seller.rozetka.com.ua/sites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: process.env.ROZETKA_LOGIN, password: Buffer.from(process.env.ROZETKA_PASSWORD || "").toString("base64") }) }); tok = ((await r.json()).content || {}).access_token; }
  const RH = { Authorization: "Bearer " + tok, "Content-Language": "uk", Accept: "application/json" };
  for (const id of IDS) { const r = await g("https://api-seller.rozetka.com.ua/goods/all?price_offer_id=" + id, RH); const c = r.j.content || {}, it = (c.items || c.goods || []).find((x) => String(x.price_offer_id) === id); console.log("CK RZ " + id + " " + r.s + " " + (it ? S(Object.fromEntries(Object.entries(it).filter(([k, v]) => !/desc|photo|image|picture|param|detail/i.test(k) && v !== null && typeof v !== "object")), 1100) + " ST " + S(Object.fromEntries(Object.entries(it).filter(([k, v]) => /status|error|moder|reason|block/i.test(k) && v)), 600) : "немає; " + S(c._meta || r.j, 200))); await sl(400); }
  const EH = { Authorization: "Bearer " + process.env.EPICENTR_TOKEN, Accept: "application/json" }, A = "https://merchant-api.epicentrm.com.ua";
  for (const p of ["/v2/pim/products?filter%5Bskus%5D%5B%5D=9900011", "/v2/pim/products?filter%5Bsku%5D=9900011", "/v3/oms/products?sku=9900011", "/v1/offers?sku=9900011", "/v1/offers/9900011", "/v1/products?sku=9900011"]) { const r = await g(A + p, EH); console.log("CK EPI " + p + " " + r.s + " " + S(r.j, 700)); await sl(400); }
  const r = await g("https://my.prom.ua/api/v1/products/3335894706", { Authorization: "Bearer " + process.env.PROM_API_TOKEN }); const p = r.j.product || {}; console.log("CK PROM " + r.s + " " + S({ st: p.status, pr: p.presence, price: p.price, q: p.quantity_in_stock, sell: p.selling_type, mod: p.date_modified }));
})();
// перевірка 11:35
