"use strict";
// 15.12.2026: діагностика — що Prom реально має по товарах (за external_id = id офера у фіді): наявність, кількість, статус.
// Лише читання. Запуск: workflow prom-probe.yml, input ids="id1,id2,..." (порожньо — зміни останнього API-пушу).
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const ROOT = path.join(__dirname, "..");
const TOKEN = String(process.env.PROM_API_TOKEN || "").trim();
const API = "https://my.prom.ua/api/v1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  if (!TOKEN) { console.log("PROBE: немає PROM_API_TOKEN"); return; }
  let ids = String(process.env.IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const log = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "prom-stock-log.json"), "utf8"));
  const want = {};
  if (!ids.length && log.length) { const t = log[0].t; log.filter((e) => e.t === t).forEach((e) => { ids.push(e.id); want[e.id] = e.to; }); }
  const x = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "prom.xml.gz"))).toString("utf8");
  const vc = {};
  for (const o of x.matchAll(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g)) {
    const id = (o[1].match(/\bid="([^"]+)"/) || [])[1];
    if (ids.includes(id)) vc[id] = (o[2].match(/<vendorCode>([^<]+)/) || [])[1] || "";
  }
  const H = { Authorization: "Bearer " + TOKEN, Accept: "application/json" };
  let ok = 0, bad = 0, nf = 0;
  for (const id of ids) {
    if (/^import:/.test(id)) { // статус імпорту + чи новий файл уже віддається за адресою фіду
      const r = await fetch(API + "/products/import/status/" + id.slice(7), { headers: H }); console.log("PROBE import HTTP " + r.status + " " + (await r.text()).slice(0, 500));
      const f = await fetch("https://dklyminc-create.github.io/letimo-feeds/prom.xml.gz"); const u = zlib.gunzipSync(Buffer.from(await f.arrayBuffer())).toString("utf8");
      console.log("PROBE файл фіду: " + f.headers.get("last-modified") + ", карток з устілкою в назві " + (u.match(/\(устілка /g) || []).length); continue;
    }
    const r = await fetch(API + "/products/by_external_id/" + encodeURIComponent(id), { headers: H });
    const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) {}
    const p = j.product || {};
    const exp = want[id];
    const got = p.presence === "not_available" ? "0" : String(p.quantity_in_stock ?? "a");
    const match = exp == null ? "" : (exp === "0" ? p.presence === "not_available" : p.presence === "available" && (exp === "a" || String(p.quantity_in_stock) === exp));
    if (r.status !== 200) nf++; else if (match) ok++; else bad++;
    console.log("PROBE " + id + " " + (vc[id] || "") + " HTTP " + r.status + " prom_id=" + (p.id || "-") + " presence=" + (p.presence || "-") + " qty=" + (p.quantity_in_stock ?? "-") + " status=" + (p.status || "-") + " desc_len=" + String(p.description || "").length + " pay_note=" + (/Пакунок малюка/.test(String(p.description || "")) ? "так" : "ні") + " url=" + (p.url || "-") + " name=" + (p.name || "-") + " | " + ((p.name_multilang || {}).uk || "-") + " стелька=" + ((String(p.description || "").match(/Длина стельки, [^<]*/) || String(((p.description_multilang || {}).uk) || "").match(/Довжина устілки, [^<]*/) || ["-"])[0]) + (exp != null ? " очікувано=" + exp + (match ? " OK" : " НЕ ЗБІГАЄТЬСЯ") : "") + (r.status !== 200 ? " " + t.slice(0, 150) : ""));
    await sleep(400);
  }
  console.log("PROBE підсумок: збігається " + ok + ", не збігається " + bad + ", не знайдено/помилка " + nf + " з " + ids.length);
})().catch((e) => console.log("PROBE: " + e.message));
