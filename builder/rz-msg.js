"use strict";
// 02.12.2026: повідомлення покупцю в чат замовлення Rozetka №914014451 (Дмитро підтвердив «Надсилай»). Разове, з захистом від повтору.
const fs = require("fs"), path = require("path");
const API = "https://api-seller.rozetka.com.ua";
const TOKEN = String(process.env.ROZETKA_API_TOKEN || "").trim(), LOGIN = String(process.env.ROZETKA_LOGIN || "").trim(), PASS = String(process.env.ROZETKA_PASSWORD || "").trim();
const ORDER = 914014451;
const MARK = path.join(__dirname, "..", "_diag", "rz-msg-914014451.sent");
const BODY = `Добрий вечір! Дякуємо за замовлення в LETIMO 🙂

Перепрошуємо, з набором Littlest Pet Shop «Сафарі» в нас вийшла накладка, і відправити саме його ми не зможемо. Щоб ви не залишились без подарунка, пропонуємо заміну за тією ж ціною (796 грн, без доплати):

1. Littlest Pet Shop «Шоу талантів» — зазвичай 900 грн;
2. Littlest Pet Shop «Полювання на скарби» — повернемо вам різницю 25 грн.

Обидва набори можемо відправити вже завтра. Напишіть, будь ласка, який обираєте. Якщо заміна не підходить, також напишіть — все оформимо без проблем. Ще раз вибачте за незручність!`;
async function rz(m, u, t, b) { const r = await fetch(API + u, { method: m, headers: { "Content-Type": "application/json", "Content-Language": "uk", ...(t ? { Authorization: "Bearer " + t } : {}) }, body: b ? JSON.stringify(b) : undefined }); const tx = await r.text(); try { return JSON.parse(tx); } catch (e) { return { http: r.status, text: tx.slice(0, 300) }; } }
const red = (o) => JSON.parse(JSON.stringify(o, (k, v) => (/phone|email|first_name|last_name|second_name|full_name|address/i.test(k) ? "***" : v)));
(async () => {
  const out = { at: new Date().toISOString() };
  if (fs.existsSync(MARK)) { out.skip = "уже надіслано раніше: " + fs.readFileSync(MARK, "utf8"); }
  else {
    let t = TOKEN; if (!t) { const j = await rz("POST", "/sites", null, { username: LOGIN, password: Buffer.from(PASS).toString("base64") }); t = j && j.content && j.content.access_token; }
    const o = await rz("GET", "/orders/" + ORDER + "?expand=user,chats", t);
    const oc = (o && o.content) || {};
    out.order = red({ id: oc.id, status: oc.status, user_id: oc.user_id || (oc.user && oc.user.id), chats: oc.chats });
    const chats = await rz("GET", "/messages/search?order_id=" + ORDER, t);
    out.chats = red(chats);
    const cc = (chats && chats.content && (chats.content.chats || chats.content.items)) || [];
    const chat = cc[0] || (oc.chats && oc.chats[0]) || null;
    const req = { body: BODY, order_id: ORDER, receiver_id: out.order.user_id };
    if (chat && (chat.id || chat.chat_id)) req.chat_id = chat.id || chat.chat_id;
    const res = await rz("POST", "/messages/create", t, req);
    out.request = Object.assign({}, req, { body: "(текст " + BODY.length + " симв.)" });
    out.result = red(res);
    if (res && res.success) fs.writeFileSync(MARK, new Date().toISOString());
  }
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "rz-msg.json"), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out).slice(0, 3000));
})().catch((e) => console.log("помилка " + e.message));
