"use strict";
// 12.12.2026 (Дмитро): нові ціни Тімі — сайт/бутик на рівні ринку (прибуток ≥50 грн), маркетплейси — у збирачі фідів (_data/timi-prices.json).
// Сайт: Horoshop catalog/import price; KeyCRM: ціна оферу (POS бутика). Пісочники в KeyCRM не піднімаємо, поки не буде нових бирок.
const fs = require("fs"), path = require("path");
const P = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "_data", "timi-prices.json"), "utf8"));
const MODE = fs.readFileSync(path.join(__dirname, "..", "_diag", "timi-prices.run"), "utf8").trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HS = "https://letimo.com.ua/api/";
async function hs(fn, body) { const r = await fetch(HS + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { status: "ERR", t: t.slice(0, 200) }; } }
const KB = "https://openapi.keycrm.app/v1", KH = { Authorization: "Bearer " + String(process.env.KEYCRM_API_KEY || "").trim(), "Content-Type": "application/json", Accept: "application/json" };
async function kc(method, url, body) { for (let a = 0; a < 3; a++) { const r = await fetch(KB + url, { method, headers: KH, body: body ? JSON.stringify(body) : undefined }); if (r.status === 429) { await sleep(5000); continue; } const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t.slice(0, 200); } await sleep(1100); return { status: r.status, body: j }; } }
(async () => {
  const arts = Object.keys(P);
  const a = await hs("auth", { login: String(process.env.HS_LOGIN || "").trim(), password: String(process.env.HS_PASSWORD || "") }); if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token;
  const before = await hs("catalog/export", { token, expr: { article: arts } });
  const site0 = {}; ((before.response && before.response.products) || []).forEach((p) => { site0[p.article] = p.price; });
  const log = { mode: MODE, siteBefore: site0 };
  if (MODE === "live") {
    const imp = await hs("catalog/import", { token, products: arts.map((s) => ({ article: s, price: P[s].site })) });
    log.import = ((imp.response && imp.response.log) || []).filter((l) => (l.info || []).some((i) => i.code !== 0 && i.code !== "0")).slice(0, 20);
    await sleep(10000);
    const after = await hs("catalog/export", { token, expr: { article: arts } });
    const s1 = {}; ((after.response && after.response.products) || []).forEach((p) => { s1[p.article] = p.price; });
    log.siteBad = arts.filter((s) => Number(s1[s]) !== P[s].site).map((s) => s + ":" + s1[s] + "≠" + P[s].site);
    // KeyCRM
    const offs = [];
    for (const s of arts) {
      const r = await kc("GET", "/offers?filter[sku]=" + s); const o = ((r.body && r.body.data) || []).find((x) => x.sku === s); if (!o) { offs.push({ s, err: "нема" }); continue; }
      const want = P[s].site > P[s].old ? o.price : P[s].site; // не піднімаємо в KeyCRM (бирки)
      if (Number(o.price) !== want) { const u = await kc("PUT", "/offers", { offers: [{ id: o.id, sku: o.sku, price: want }] }); offs.push({ s, from: o.price, to: want, st: u.status }); }
    }
    log.keycrm = offs;
  }
  console.log("TPLOG " + JSON.stringify(log));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
