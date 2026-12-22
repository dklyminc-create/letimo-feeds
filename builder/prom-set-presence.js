"use strict";
// 22.12.2026: точкова зміна наявності на Prom за ВНУТРІШНІМ id Prom (POST /products/edit).
// Для товарів, які edit_by_external_id не обробляє. Запуск: workflow prom-set-presence.yml,
// inputs: prom_ids="id1,id2", presence=not_available|available, qty (необов'язково).
const TOKEN = String(process.env.PROM_API_TOKEN || "").trim();
const API = "https://my.prom.ua/api/v1";
const ids = String(process.env.PROM_IDS || "").split(",").map((s) => s.trim()).filter((s) => /^\d+$/.test(s));
const presence = String(process.env.PRESENCE || "not_available").trim();
const qtyRaw = String(process.env.QTY || "").trim();
(async () => {
  if (!TOKEN) throw new Error("немає PROM_API_TOKEN");
  if (!ids.length) throw new Error("не задано prom_ids");
  if (!["available", "not_available"].includes(presence)) throw new Error("presence: available або not_available");
  const H = { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json", Accept: "application/json", "X-LANGUAGE": "uk" };
  const items = ids.map((id) => {
    const it = { id: Number(id), presence };
    if (presence === "not_available") it.quantity_in_stock = 0;
    else if (qtyRaw !== "") it.quantity_in_stock = Number(qtyRaw);
    return it;
  });
  const r = await fetch(API + "/products/edit", { method: "POST", headers: H, body: JSON.stringify(items) });
  console.log("EDIT HTTP", r.status, (await r.text()).slice(0, 500));
  for (const id of ids) {
    const g = await fetch(API + "/products/" + id, { headers: H });
    const p = ((await g.json().catch(() => ({}))).product) || {};
    console.log("CHECK", id, p.sku || "", "presence=" + p.presence, "qty=" + p.quantity_in_stock, "status=" + p.status);
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
