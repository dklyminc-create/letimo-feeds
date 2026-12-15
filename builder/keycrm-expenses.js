// Комісії маркетплейсів у «Витрати» замовлень KeyCRM (15.12.2026).
// KeyCRM сам записує комісію лише з Rozetka і Prom (Prom — тільки для нових замовлень після ввімкнення «Зберігати витрати»).
// Цей скрипт дописує решту:
//   • Prom    — комісію з API Prom (cpa_commission) для замовлень, де KeyCRM її не записав;
//   • Kasta   — фактичні списання з гарантійного рахунку hub.kasta.ua (комісія й послуги) + утримання при виплаті;
//   • Епіцентр — 15% від суми замовлення (ставка Дмитра), коли замовлення передане в доставку або виконане.
// Скасовані замовлення витрат не отримують (а автоматично додані раніше — скасовуються).
// Свої витрати позначає в описі « · авто», щоб не чіпати ручні й ті, що записав сам KeyCRM.
// DRY=1 — лише показати, що зробив би.
const fs = require("fs");
const path = require("path");

const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const PROM = String(process.env.PROM_API_TOKEN || "").trim();
const KASTA = String(process.env.KASTA_API_TOKEN || "").trim();
const DRY = process.env.DRY === "1";
const SINCE = process.env.SINCE || "2026-10-01";
const KASTA_CONTRACT = process.env.KASTA_CONTRACT || "89de7060-8584-48d5-a7cd-ea0fc526865f";
const EPI_RATE = 0.15;
const TYPE = Number(process.env.EXPENSE_TYPE_ID || 8);
const TAG = " · авто";
const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "_diag", "keycrm-expenses.json");
const CACHE = path.join(ROOT, "_data", "keycrm-expenses-cache.json"); // Prom-замовлення, де комісії немає (щоб не питати щоразу)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r2 = (x) => Math.round(Number(x) * 100) / 100;

async function kc(method, url, body) {
  for (let a = 0; a < 5; a++) {
    const r = await fetch("https://openapi.keycrm.app/v1" + url, { method, headers: { Authorization: "Bearer " + KEY, Accept: "application/json", "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429) { await sleep(15000 * (a + 1)); continue; }
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
    await sleep(1100); // ліміт Open API — 60 запитів/хв
    return { status: r.status, body: j, raw: j ? null : t.slice(0, 200) };
  }
  return { status: 429, body: null };
}

async function promOrder(id) {
  try {
    const r = await fetch("https://my.prom.ua/api/v1/orders/" + encodeURIComponent(id), { headers: { Authorization: "Bearer " + PROM, Accept: "application/json" } });
    const j = await r.json().catch(() => null);
    return { status: r.status, order: j && j.order };
  } catch (e) { return { status: "NET " + e.message }; }
}

async function kastaTxns() {
  const end = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const u = "https://hub.kasta.ua/api/organization-account/transactions/list?amount_to_refund=true&contract_uuid=" + KASTA_CONTRACT + "&start_dt=" + SINCE + "&end_dt=" + end;
  try {
    const r = await fetch(u, { headers: { Authorization: KASTA, Accept: "application/json" } });
    const j = await r.json().catch(() => null);
    return { status: r.status, items: (j && j.items) || null };
  } catch (e) { return { status: "NET " + e.message, items: null }; }
}

(async () => {
  const log = { at: new Date().toLocaleString("uk-UA", { timeZone: "Europe/Kyiv" }), dry: DRY, since: SINCE, errors: [] };
  const finish = () => {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(log, null, 1));
    const s = log.summary || {};
    console.log("KeyCRM витрати" + (DRY ? " (DRY)" : "") + ": додано " + (s.added || 0) + ", скасовано " + (s.canceled || 0) + ", вже були " + (s.ok || 0) +
      " | Prom " + JSON.stringify(log.prom || {}) + " | Kasta " + JSON.stringify(log.kasta || {}) + " | Епіцентр " + JSON.stringify(log.epi || {}));
    if (log.errors.length) { console.log("ПОМИЛКИ: " + log.errors.slice(0, 20).join(" | ")); process.exitCode = 1; }
  };
  if (!KEY) { log.errors.push("немає KEYCRM_API_KEY"); return finish(); }

  const src = await kc("GET", "/order/source?limit=50");
  const sources = ((src.body && src.body.data) || []);
  const sid = (re) => (sources.find((s) => re.test(String(s.driver || "") + " " + String(s.name || ""))) || {}).id;
  const S = { prom: sid(/promua|prom/i), kasta: sid(/kasta/i), epi: sid(/epicentr|епіцентр/i) };
  log.sources = S;
  const st = await kc("GET", "/order/status?limit=50");
  const stat = {}; ((st.body && st.body.data) || []).forEach((x) => { stat[x.id] = { name: x.name, group: x.group_id }; });
  const cancelGroup = (Object.values(stat).find((x) => /скасов/i.test(x.name)) || {}).group || 6;
  const et = await kc("GET", "/order/expense-type?limit=50");
  log.expense_type = (((et.body && et.body.data) || []).find((x) => x.id === TYPE) || {}).name || null;
  if (!S.prom || !S.kasta || !S.epi || !log.expense_type) { log.errors.push("не знайшов джерела або тип витрати: " + JSON.stringify(S) + " тип " + log.expense_type); return finish(); }

  // замовлення трьох джерел від SINCE
  const orders = [];
  for (let p = 1; p <= 60; p++) {
    const r = await kc("GET", "/order?limit=50&page=" + p + "&include=expenses&sort=-id");
    const d = (r.body && r.body.data) || [];
    if (r.status !== 200) { log.errors.push("KeyCRM /order HTTP " + r.status); return finish(); }
    let older = false;
    d.forEach((o) => { if (String(o.created_at || "") < SINCE) older = true; else if ([S.prom, S.kasta, S.epi].includes(o.source_id)) orders.push(o); });
    if (older || !d.length || (r.body.meta && p >= r.body.meta.last_page)) break;
  }
  log.orders = orders.length;

  // Kasta: фактичні списання по замовленнях
  const kt = {};
  if (orders.some((o) => o.source_id === S.kasta)) {
    const k = await kastaTxns();
    log.kasta = { api: k.status, rows: k.items ? k.items.length : 0 };
    if (!k.items) log.errors.push("Kasta: не віддала історію гарантійного рахунку (" + k.status + ") — Kasta пропускаю");
    else k.items.forEach((i) => { if (!i.order_id) return; (kt[i.order_id] = kt[i.order_id] || []).push(i); });
  }

  let cache = {}; try { cache = JSON.parse(fs.readFileSync(CACHE, "utf8")); } catch (e) {}
  cache.promNone = cache.promNone || {};
  log.groups = Object.fromEntries(Object.entries(stat).map(([k, v]) => [k, v.group]));
  const plan = []; const sum = { added: 0, canceled: 0, ok: 0 };
  const prom = { checked: 0, found: 0, none: 0, err: 0 }; const epi = { n: 0, waiting: 0 };
  for (const o of orders) {
    const exps = (o.expenses || []).filter((e) => e.status !== "canceled");
    const mine = exps.filter((e) => String(e.description || "").endsWith(TAG));
    const native = exps.filter((e) => !String(e.description || "").endsWith(TAG) && e.expense_type_id === TYPE);
    const cancelled = (stat[o.status_id] || {}).group === cancelGroup;
    const grp = (stat[o.status_id] || {}).group;
    const want = [];
    if (!cancelled && !native.length) {
      if (o.source_id === S.prom) {
        if (mine.length) want.push(...mine.map((e) => ({ key: String(e.description).slice(0, -TAG.length), amount: r2(e.amount) })));
        else if (PROM && !(cache.promNone[o.id] && (grp === 5 || Date.now() - cache.promNone[o.id] < 2 * 864e5))) {
          prom.checked++;
          const p = await promOrder(o.source_uuid);
          const c = p.order && p.order.cpa_commission;
          if (p.status !== 200) prom.err++;
          else if (c && Number(c.amount) > 0 && !c.is_refunded) { prom.found++; want.push({ key: "Комісія Prom", amount: r2(c.amount) }); }
          else { prom.none++; cache.promNone[o.id] = Date.now(); }
          if (prom.checked <= 3) log["prom_sample_" + prom.checked] = { order: o.id, prom: o.source_uuid, http: p.status, cpa_commission: c || null };
          await sleep(300);
        }
      } else if (o.source_id === S.epi) {
        if (grp === 4 || grp === 5) { epi.n++; want.push({ key: "Комісія Епіцентр 15%", amount: r2(Number(o.grand_total) * EPI_RATE) }); }
        else epi.waiting++;
      } else if (o.source_id === S.kasta && kt[o.source_uuid]) {
        const rows = kt[o.source_uuid];
        if (!rows.some((i) => i.type === "Cancelled")) {
          const main = rows.find((i) => /^(Created|Delivered|Revenue)$/.test(i.type));
          if (main && Number(main.account) < 0) want.push({ key: "Kasta: комісія і послуги", amount: r2(-Number(main.account)) });
          if (main && Number(main.revenue_fee) > 0 && Number(main.income_sum) > Number(main.revenue_fee)) want.push({ key: "Kasta: утримання при виплаті", amount: r2(Number(main.income_sum) - Number(main.revenue_fee)) });
        }
      }
    }
    // звірка: зайве своє — скасувати, бракує — додати
    const keep = new Set();
    for (const w of want) {
      const hit = mine.find((e) => String(e.description) === w.key + TAG && r2(e.amount) === w.amount && !keep.has(e.id));
      if (hit) { keep.add(hit.id); sum.ok++; continue; }
      plan.push({ op: "add", order: o.id, src: o.source_id, amount: w.amount, desc: w.key + TAG, total: o.grand_total });
    }
    mine.filter((e) => !keep.has(e.id)).forEach((e) => plan.push({ op: "cancel", order: o.id, expense: e.id, amount: e.amount, desc: e.description }));
  }
  log.prom = prom; log.epi = epi;
  log.plan_sample = plan.slice(0, 25);
  log.plan_by = plan.reduce((a, x) => { const k = x.op + ":" + (x.src === S.prom ? "prom" : x.src === S.kasta ? "kasta" : x.src === S.epi ? "epi" : "?"); a[k] = (a[k] || 0) + 1; return a; }, {});

  if (!DRY) {
    for (const x of plan) {
      if (x.op === "add") {
        const r = await kc("POST", "/order/" + x.order + "/expense", { expense_type_id: TYPE, amount: x.amount, description: x.desc, status: "paid" });
        if (r.status >= 200 && r.status < 300) sum.added++; else log.errors.push("додати #" + x.order + ": HTTP " + r.status + " " + JSON.stringify(r.body || r.raw).slice(0, 160));
      } else {
        const r = await kc("PUT", "/order/" + x.order + "/expense/" + x.expense, { status: "canceled" });
        if (r.status >= 200 && r.status < 300) sum.canceled++; else log.errors.push("скасувати #" + x.order + ": HTTP " + r.status);
      }
      if (log.errors.length > 10) { log.errors.push("зупинився після 10 помилок"); break; }
    }
    // перевірка: перечитати змінені замовлення
    const touched = [...new Set(plan.map((x) => x.order))].slice(0, 200);
    const chk = { ok: 0, bad: [] };
    for (const id of touched) {
      const r = await kc("GET", "/order/" + id + "?include=expenses");
      const ex = ((r.body && r.body.expenses) || []).filter((e) => e.status !== "canceled" && String(e.description || "").endsWith(TAG));
      const need = plan.filter((x) => x.order === id && x.op === "add");
      if (need.every((n) => ex.some((e) => e.description === n.desc && r2(e.amount) === n.amount))) chk.ok++; else chk.bad.push(id);
    }
    log.verify = { ok: chk.ok, bad: chk.bad.length, bad_ex: chk.bad.slice(0, 20) };
    if (chk.bad.length) log.errors.push("перевірка: витрати не знайдено в " + chk.bad.length + " замовленнях");
  } else {
    sum.added = plan.filter((x) => x.op === "add").length; sum.canceled = plan.filter((x) => x.op === "cancel").length;
  }
  log.summary = sum;
  if (!DRY) fs.writeFileSync(CACHE, JSON.stringify(cache));
  finish();
})().catch((e) => { console.error(e); process.exitCode = 1; });
