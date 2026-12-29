"use strict";
// 29.12.2026 (Дмитро): відпустка постачальника — сайт letimo.com.ua. Дроп Talvi і ДоРечі, якого немає на нашому складі, → «Немає в наявності».
// Kiddisvit на сайті веде builder/kd-sync.js (там теж враховано паузу).
// Скрипт Google (залишки Talvi) шле на сайт зміни постачальника і може щось увімкнути — тому перевіряємо щогодини повторно:
//   повна перевірка — раз на 3 год, між ними — лише ті артикули Talvi, де в постачальника змінилась кількість, + увесь ДоРечі.
// Після відпустки: Talvi — повертаємо те, що самі зняли (_data/site-supplier-pause.json → off) і що є в постачальника;
// ДоРечі повертає builder/site-drop-presence.js (за фідом Prom).
const fs = require("fs"), path = require("path"); const P = require("./supplier-pause");
const D = path.join(__dirname, "..", "_data"), ST = path.join(D, "site-supplier-pause.json");
const SRC = "https://letimo.com.ua/content/export/9aec9cbbb7b577072f1ee03a1e75285a.xml", API = "https://letimo.com.ua/api/";
const IN = "В наявності", OUT = "Немає в наявності", DRY = process.env.DRY === "1";
const J = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return d; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function hs(fn, body) { for (let a = 0; a < 6; a++) { let t = ""; try { const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) }); t = await r.text(); const j = JSON.parse(t); if (j.status !== "HTTP_ERROR" || a === 5) return j; } catch (e) { if (a === 5) throw new Error("Horoshop " + fn + ": " + e.message + " " + t.slice(0, 120)); } await sleep(10000 * (a + 1)); } }
let TK = null, TA = 0; async function tok() { if (TK && Date.now() - TA < 480000) return TK; const j = await hs("auth", { login: String(process.env.HS_LOGIN || "").trim(), password: String(process.env.HS_PASSWORD || "") }); if (j.status !== "OK") throw new Error("auth " + j.status); TK = j.response.token; TA = Date.now(); return TK; }
const pres = (p) => { const v = p && p.presence; if (v == null) return ""; if (typeof v === "string") return v.trim(); const t = v.value || v.title || v.ua || ""; return String(typeof t === "object" ? (t.ua || t.uk || "") : t).trim(); };
async function live(arts) { const m = new Map(); for (let i = 0; i < arts.length; i += 100) { const j = await hs("catalog/export", { token: await tok(), expr: { article: arts.slice(i, i + 100) }, limit: 500 }); if (j.status === "OK") (j.response.products || []).forEach((p) => p.article && m.set(String(p.article).trim(), pres(p))); else if (j.status !== "EMPTY") throw new Error("export " + j.status + " " + JSON.stringify(j.response || {}).slice(0, 150)); } return m; }
async function put(arts, v) { let ok = 0; const er = []; for (let i = 0; i < arts.length; i += 100) { const p = arts.slice(i, i + 100); const j = await hs("catalog/import", { token: await tok(), products: p.map((a) => ({ article: a, presence: v })) }); if (j.status === "OK" || j.status === "WARNING") ok += p.length; else er.push(j.status + " " + JSON.stringify(j.response || {}).slice(0, 150)); } return { ok, er }; }
(async () => {
  const s = J(ST, { off: {}, q: {}, full: 0 }), on = ["talvi", "dorechi"].filter(P.active), back = ["talvi"].filter((k) => !P.active(k) && Object.values(s.off).includes(k));
  if (!on.length && !back.length) { console.log("Сайт/відпустка: немає що робити"); return; }
  const O = P.own(); if (!O) throw new Error("немає залишків KeyCRM");
  const sheet = {}; const rows = J(path.join(D, "sheets", "1ZAh8By5KHTX_YDADrLq9kYtFds8yiW_1GLaPp1TAT3I.json"), {})["Talvi_залишки"] || []; rows.slice(1).forEach((r) => { sheet[String(r[0])] = Number(r[7]) || 0; });
  if (Object.keys(sheet).length < 3000) throw new Error("таблиця Talvi неповна");
  if (on.length) {
    const r = await fetch(SRC, { headers: { "Accept-Encoding": "identity" } }); if (!r.ok) throw new Error("експорт сайту " + r.status);
    const x = await r.text(); if (!/<\/yml_catalog>\s*$/.test(x)) throw new Error("експорт сайту неповний");
    const sup = new Map(); (x.match(/<offer\b[\s\S]*?<\/offer>/g) || []).forEach((o) => { const a = P.val(o, "vendorCode"), k = P.supplier(P.val(o, "vendor"), a, ""); if (a && on.includes(k) && !((O.get(P.norm(a)) || 0) > 0)) sup.set(a, k); });
    Object.keys(J(path.join(D, "talvi-new-skus.json"), { skus: {} }).skus || {}).forEach((a) => { if (on.includes("talvi") && !sup.has(a) && !((O.get(P.norm(a)) || 0) > 0)) sup.set(a, "talvi"); });
    const full = Date.now() - (s.full || 0) > 3 * 3600e3;
    const chk = [...sup.keys()].filter((a) => full || sup.get(a) === "dorechi" || s.q[a] !== sheet[a]);
    const cur = await live(chk), bad = [...cur].filter(([a, v]) => v !== OUT).map((e) => e[0]);
    const cnt = {}; bad.forEach((a) => { const k = sup.get(a) + " «" + cur.get(a) + "»"; cnt[k] = (cnt[k] || 0) + 1; });
    console.log("Сайт/відпустка: " + (full ? "повна" : "коротка") + " перевірка, артикулів " + chk.length + ", знайдено " + cur.size + ", зняти " + bad.length + " " + JSON.stringify(cnt));
    if (DRY) return;
    const w = await put(bad, OUT); bad.forEach((a) => { if (cur.get(a) === IN) s.off[a] = sup.get(a); });
    const again = bad.length ? await live(bad) : new Map(), left = [...again].filter(([a, v]) => v !== OUT);
    console.log("Сайт/відпустка: записано " + w.ok + ", перевірка після запису — ще ввімкнено " + left.length + (w.er.length ? "; помилки " + w.er.slice(0, 3).join(" | ") : ""));
    if (full && !w.er.length) s.full = Date.now(); if (!w.er.length && !left.length) sup.forEach((k, a) => { if (k === "talvi") s.q[a] = sheet[a]; });
    if (w.er.length || left.length) process.exitCode = 1;
  }
  if (back.length) {
    const arts = Object.keys(s.off).filter((a) => s.off[a] === "talvi"), up = arts.filter((a) => sheet[a] > 0 || (O.get(P.norm(a)) || 0) > 0);
    console.log("Сайт/відпустка: Talvi повернувся — знімали " + arts.length + ", є в постачальника " + up.length);
    if (!DRY) { const w = await put(up, IN); if (w.er.length) { console.log(w.er.slice(0, 3).join(" | ")); process.exitCode = 1; } else { arts.forEach((a) => delete s.off[a]); s.q = {}; s.full = 0; } }
  }
  if (!DRY) fs.writeFileSync(ST, JSON.stringify(s));
})().catch((e) => { console.log("Сайт/відпустка: помилка — " + e.message); process.exitCode = 1; });
