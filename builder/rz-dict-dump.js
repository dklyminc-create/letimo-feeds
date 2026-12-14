"use strict";
// 14.12.2026: зберігає довідник характеристик Rozetka (лише потрібні фільтри) у _data/rz-dict.json. Лише читання з Rozetka.
const fs = require("fs");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WANT = ["Сезон", "Зріст", "Дитячий вік", "Вік", "Стать дитини", "Стать", "Матеріал", "Вид тканини", "Країна-виробник товару", "Колір", "Окружність голови"];
async function rzToken() {
  if (process.env.ROZETKA_API_TOKEN) return process.env.ROZETKA_API_TOKEN;
  const r = await fetch("https://api-seller.rozetka.com.ua/sites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: process.env.ROZETKA_LOGIN, password: Buffer.from(process.env.ROZETKA_PASSWORD || "").toString("base64") }) });
  const j = await r.json(); return j.content && j.content.access_token;
}
(async () => {
  const x = fs.readFileSync("rozetka.xml", "utf8");
  const ids = [...new Set([...x.matchAll(/rz_id="(\d+)"/g)].map((m) => m[1]))];
  const H = { Authorization: "Bearer " + (await rzToken()), "Content-Language": "uk", Accept: "application/json" };
  const out = {};
  for (const id of ids) {
    const r = await fetch("https://api-seller.rozetka.com.ua/market-categories/category-options?category_id=" + id, { headers: H });
    const j = await r.json().catch(() => ({})); let o = j.content || []; if (typeof o === "string") o = JSON.parse(o);
    const g = {};
    for (const e of o) { const nm = String(e.name || "").trim(); if (!WANT.includes(nm)) continue;
      const k = g[nm] = g[nm] || { id: e.id, type: e.attr_type, filter: e.filter_type, vals: {} }; if (e.value_id) k.vals[e.value_name] = e.value_id; }
    out[id] = g; await sleep(250);
  }
  fs.mkdirSync("_data", { recursive: true });
  fs.writeFileSync("_data/rz-dict.json", JSON.stringify(out));
  for (const [id, g] of Object.entries(out)) for (const [nm, k] of Object.entries(g))
    console.log("RZD " + id + " | " + nm + " | " + k.id + " | " + k.type + " | " + k.filter + " | " + Object.keys(k.vals).length + " | " + Object.keys(k.vals).slice(0, 60).join(" ; "));
})();
