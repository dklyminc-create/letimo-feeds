"use strict";
// 01.12.2026 діагностика (лише читання): усі поля ціни Kiddisvit для 838570 і статистика clientPrice vs clientPriceWithoutAction.
const fs = require("fs"), path = require("path");
const KDS = "https://b2b.kiddisvit.ua/api/v2/", KTOKEN = String(process.env.KDS_TOKEN || "").trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function kds(fn, body) { const r = await fetch(KDS + fn, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + KTOKEN, "Content-Type": "application/json", Accept: "application/json" }, body: body ? JSON.stringify(body) : undefined }); return JSON.parse(await r.text()); }
(async () => {
  const out = { at: new Date().toISOString() };
  const cl = (await kds("clients/list")).data.clients[0];
  out.client = Object.keys(cl);
  const prods = (await kds("catalog/products/ua/1")).data.products || [];
  out.cat00524 = prods.find((p) => String(p.sku || "").trim() === "00524") || null;
  const id2sku = {}; prods.forEach((p) => { id2sku[String(p.productID)] = String(p.sku || "").trim(); });
  const ids = prods.map((p) => p.productID);
  let n = 0, act = 0; const ex = []; const ratio = {};
  for (let i = 0; i < ids.length; i += 200) {
    const j = await kds("products/rests/prices", { clientID: cl.ClientID, ContractID: cl.ContractID, warehouses: [{ warehouseID: "Dnepr" }, { warehouseID: "NTV20" }, { warehouseID: "NTV30" }], products: ids.slice(i, i + 200) });
    const list = (j.data && (j.data.products || j.data)) || [];
    (Array.isArray(list) ? list : []).forEach((x) => {
      const sku = id2sku[String(x.ProductID)] || String(x.ProductArticle || "").trim();
      if (sku === "00524") out.raw00524 = Object.assign({}, x); if (sku === "838570") out.raw838570 = Object.fromEntries(Object.entries(x).filter(([k]) => k !== "rest"));
      const a = Number(x.clientPrice) || 0, b = Number(x.clientPriceWithoutAction) || 0;
      if (a > 0 && b > 0) { n++; if (a < b - 0.01) { act++; if (ex.length < 10) ex.push([sku, a, b]); } const r = Math.round(b / a * 100); ratio[r] = (ratio[r] || 0) + 1; }
    });
    await sleep(300);
  }
  out.stats = { n, clientPriceBelowWithoutAction: act, examples: ex, ratioTop: Object.entries(ratio).sort((p, q) => q[1] - p[1]).slice(0, 8) };
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "kd-price-diag.json"), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out).slice(0, 3000));
})().catch((e) => console.log("помилка " + e.message));
