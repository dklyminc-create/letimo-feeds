// Комісії маркетплейсів у «Витрати» замовлень KeyCRM (15.12.2026).
// KeyCRM сам записує комісію лише з Rozetka і Prom (Prom — тільки для нових замовлень після ввімкнення «Зберігати витрати»).
// Цей скрипт дописує решту:
//   • Kasta   — комісія з API Kasta (/api/orders/list): Σ(new_price − supplier_price) мінус бонус Kasta (його Kasta компенсує продавцю);
//   • Епіцентр — фактична комісія з рахунку Епіцентру (/v1/billing/orders/{uuid}/invoice → orderCommissionTotal),
//                а якщо API її не віддає — 15% від суми (ставка Дмитра); лише коли замовлення в доставці або виконане.
//   • Prom    — нові замовлення KeyCRM записує сам; старі (до 14.12) — разово з кабінету Prom.
// Скасовані замовлення витрат не отримують (а автоматично додані раніше — скасовуються).
// Свої витрати позначає в описі « · авто», щоб не чіпати ручні й ті, що записав сам KeyCRM.
// DRY=1 — лише показати, що зробив би.
const fs = require("fs");
const path = require("path");

const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const PROM = String(process.env.PROM_API_TOKEN || "").trim();
const KASTA = String(process.env.KASTA_API_TOKEN || "").trim();
const EPI = String(process.env.EPICENTR_TOKEN || "").trim();
const DRY = process.env.DRY === "1";
const SINCE = process.env.SINCE || "2026-10-01";
const KASTA_CONTRACT = process.env.KASTA_CONTRACT || "89de7060-8584-48d5-a7cd-ea0fc526865f";
const EPI_RATE = 0.15;
const TYPE = Number(process.env.EXPENSE_TYPE_ID || 8);
const TAG = " · авто";
const PROM_X = /^(Пром-оплата|Дешева доставка Prom)/; // 29.12.2026 (Дмитро): додаткові витрати Prom для замовлень від 29.12.2026
const PROM_X_SINCE = "2026-12-29";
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

async function kastaOrder(id) {
  try {
    const r = await fetch("https://hub.kasta.ua/api/orders/list?order_id=" + encodeURIComponent(id), { headers: { Authorization: KASTA, Accept: "application/json" } });
    const j = await r.json().catch(() => null);
    return { status: r.status, order: j && (j.items || [])[0] };
  } catch (e) { return { status: "NET " + e.message }; }
}

async function epiInvoice(uuid) {
  try {
    const r = await fetch("https://merchant-api.epicentrm.com.ua/v1/billing/orders/" + encodeURIComponent(uuid) + "/invoice", { headers: { Authorization: "Bearer " + EPI, Accept: "application/json" } });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
    return { status: r.status, body: j, raw: j ? null : t.slice(0, 120) };
  } catch (e) { return { status: "NET " + e.message }; }
}

(async () => {
  const log = { at: new Date().toLocaleString("uk-UA", { timeZone: "Europe/Kyiv" }), dry: DRY, since: SINCE, errors: [] };
  const finish = () => {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(log, null, 1));
    const s = log.summary || {};
    console.log("KeyCRM витрати" + (DRY ? " (DRY)" : "") + ": додано " + (s.added || 0) + ", скасовано " + (s.canceled || 0) + ", вже були " + (s.ok || 0) +
      " | Prom: з кабінету " + ((log.prom || {}).fromCabinet || 0) + ", без витрат " + ((log.prom || {}).without || 0) + " | Kasta " + JSON.stringify(log.kasta || {}) + " | Епіцентр " + JSON.stringify(log.epi || {}));
    if (log.errors.length) { console.log("ПОМИЛКИ: " + log.errors.slice(0, 20).join(" | ")); process.exitCode = 1; }
  };
  if (!KEY) { log.errors.push("немає KEYCRM_API_KEY"); return finish(); }

  const src = await kc("GET", "/order/source?limit=50");
  const sources = ((src.body && src.body.data) || []);
  const sid = (re) => (sources.find((s) => re.test(String(s.driver || "") + " " + String(s.name || ""))) || {}).id;
  const S = { prom: sid(/promua|prom/i), kasta: sid(/kasta/i), epi: sid(/epicentr|епіцентр/i) };
  log.sources = S;
  const pm = await kc("GET", "/order/payment-method?limit=50"); const payName = {};
  ((pm.body && pm.body.data) || []).forEach((x) => { payName[x.id] = String(x.name || "") + " " + String(x.alias || ""); });
  if (!Object.keys(payName).length) log.errors.push("не прочитав способи оплати KeyCRM: HTTP " + pm.status);
  if (DRY) console.log("PM " + JSON.stringify(payName));
  const st = await kc("GET", "/order/status?limit=50");
  const stat = {}; ((st.body && st.body.data) || []).forEach((x) => { stat[x.id] = { name: x.name, group: x.group_id }; });
  const cancelGroup = (Object.values(stat).find((x) => /скасов/i.test(x.name)) || {}).group || 6;
  const et = await kc("GET", "/order/expense-type?limit=50");
  log.expense_type = (((et.body && et.body.data) || []).find((x) => x.id === TYPE) || {}).name || null;
  if (!S.prom || !S.kasta || !S.epi || !log.expense_type) { log.errors.push("не знайшов джерела або тип витрати: " + JSON.stringify(S) + " тип " + log.expense_type); return finish(); }

  // замовлення трьох джерел від SINCE
  const orders = [];
  for (let p = 1; p <= 60; p++) {
    const r = await kc("GET", "/order?limit=50&page=" + p + "&include=expenses,payments&sort=-id");
    const d = (r.body && r.body.data) || [];
    if (r.status !== 200) { log.errors.push("KeyCRM /order HTTP " + r.status); return finish(); }
    let older = false;
    d.forEach((o) => { if (String(o.created_at || "") < SINCE) older = true; else if ([S.prom, S.kasta, S.epi].includes(o.source_id)) orders.push(o); });
    if (older || !d.length || (r.body.meta && p >= r.body.meta.last_page)) break;
  }
  log.orders = orders.length;

  let cache = {}; try { cache = JSON.parse(fs.readFileSync(CACHE, "utf8")); } catch (e) {}
  // комісії старих замовлень Prom (до 14.12), зібрані разово з кабінету Prom; is_refunded — комісію повернули (повернення)
  const KX = path.join(ROOT, "_data", "kasta-exact.json");
  let kastaExact = {}; try { kastaExact = JSON.parse(fs.readFileSync(KX, "utf8")).orders || {}; } catch (e) {}
  // свіжі точні дані з кабінету Kasta, передані щотижневим завданням: {"S5…": [переказ, списання, бонус], …}
  if (process.env.KASTA_EXACT_JSON) {
    try {
      const add = JSON.parse(process.env.KASTA_EXACT_JSON); let n = 0;
      for (const [id, v] of Object.entries(add)) { if (!/^S5[A-Z0-9]+$/.test(id) || !Array.isArray(v) || v.length !== 3 || v.some((x) => !isFinite(Number(x)))) continue; kastaExact[id] = { fee: r2(v[0]), debit: r2(v[1]), bonus: r2(v[2]) }; n++; }
      log.kasta_exact_added = n;
      if (!DRY) fs.writeFileSync(KX, JSON.stringify({ source: "hub.kasta.ua → Рахунки → Гарантійний рахунок; оновлено " + log.at, orders: kastaExact }, null, 0));
    } catch (e) { log.errors.push("KASTA_EXACT_JSON не читається: " + e.message); }
  }
  let promFile = {}; try { promFile = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "prom-commission.json"), "utf8")).orders || {}; } catch (e) {}
  cache.promNone = cache.promNone || {};
  log.groups = Object.fromEntries(Object.entries(stat).map(([k, v]) => [k, v.group]));
  const plan = []; const sum = { added: 0, canceled: 0, ok: 0 };
  const prom = { without: 0 }; const epi = { invoice: 0, rate15: 0, waiting: 0, api: {} }; const kas = { n: 0, api: {} };
  for (const o of orders) {
    const exps = (o.expenses || []).filter((e) => e.status !== "canceled");
    const mine = exps.filter((e) => String(e.description || "").endsWith(TAG));
    const native = exps.filter((e) => !String(e.description || "").endsWith(TAG) && e.expense_type_id === TYPE);
    const cancelled = (stat[o.status_id] || {}).group === cancelGroup;
    const grp = (stat[o.status_id] || {}).group;
    const want = [];
    if (!cancelled && !native.length) {
      if (o.source_id === S.prom) {
        const pc = promFile[String(o.source_uuid)];
        if (pc && !pc.refunded && pc.c > 0) { want.push({ key: "Комісія Prom", amount: r2(pc.c) }); prom.fromCabinet = (prom.fromCabinet || 0) + 1; }
        else if (mine.some((e) => !PROM_X.test(String(e.description)))) want.push(...mine.filter((e) => !PROM_X.test(String(e.description))).map((e) => ({ key: String(e.description).slice(0, -TAG.length), amount: r2(e.amount) })));
        else prom.without++;
      } else if (o.source_id === S.epi) {
        if (grp === 4 || grp === 5) {
          const uuid = o.global_source_uuid || o.source_uuid;
          let amt = null, how = "";
          const prev = mine.find((e) => /^Комісія Епіцентр/.test(String(e.description)));
          if (prev && /рахунок/.test(String(prev.description))) { amt = r2(prev.amount); how = String(prev.description).slice(0, -TAG.length); }
          else if (EPI && uuid) {
            const inv = await epiInvoice(uuid);
            epi.api[inv.status] = (epi.api[inv.status] || 0) + 1;
            if (!log.epi_sample) log.epi_sample = { order: o.id, uuid, http: inv.status, body: JSON.stringify(inv.body || inv.raw).slice(0, 600) };
            const b = inv.body && (inv.body.data || inv.body);
            const c = b && Number(b.orderCommissionTotal != null ? b.orderCommissionTotal : b.order_commission_total);
            if (inv.status === 200 && c > 0) { amt = r2(c); how = "Комісія Епіцентр (з рахунку Епіцентру)"; epi.invoice++; }
            await sleep(400);
          }
          if (amt === null) { amt = r2(Number(o.grand_total) * EPI_RATE); how = "Комісія Епіцентр 15%"; epi.rate15++; }
          want.push({ key: how, amount: amt });
        } else epi.waiting++;
      } else if (o.source_id === S.kasta) {
        const prev = mine.filter((e) => /^(Комісія )?Kasta/.test(String(e.description)));
        const ex = kastaExact[String(o.source_uuid)];
        if (ex) {
          // точні дані з кабінету Kasta (виплачене замовлення): переказ + списання з гарантійного рахунку − бонус Kasta (Kasta його доплачує)
          const net = r2(ex.fee + ex.debit - ex.bonus);
          kas.exact = (kas.exact || 0) + 1;
          if (net > 0) want.push({ key: "Kasta: комісія і доставка " + r2(ex.debit) + " + переказ " + r2(ex.fee) + (ex.bonus ? " − бонус Kasta " + r2(ex.bonus) : "") + " (з кабінету Kasta)", amount: net });
        }
        else if (prev.length && (grp === 5)) want.push(...prev.map((e) => ({ key: String(e.description).slice(0, -TAG.length), amount: r2(e.amount) })));
        else if (KASTA) {
          const k = await kastaOrder(o.source_uuid);
          kas.api[k.status] = (kas.api[k.status] || 0) + 1;
          const ko = k.order;
          if (ko) {
            let comm = 0, bonus = 0;
            (ko.ordered_items || []).forEach((i) => {
              const q = Math.max(0, Number(i.quantity || 0) - Number(i.returned_quantity || 0));
              comm += (Number(i.new_price) - Number(i.supplier_price)) * q;
              (i.bonuses || []).forEach((b) => { if (b.type === "kasta") bonus += Number(b.amount) * (Number(i.quantity) ? q / Number(i.quantity) : 1); });
            });
            comm = r2(comm); bonus = r2(bonus);
            if (!log.kasta_sample) log.kasta_sample = { order: o.id, kasta: o.source_uuid, total: o.grand_total, comm, bonus };
            const net = r2(comm - bonus);
            if (net > 0) { kas.n++; want.push({ key: bonus > 0 ? "Комісія Kasta " + comm + " − бонус Kasta " + bonus + " (Kasta його компенсує)" : "Комісія Kasta", amount: net }); }
          }
          await sleep(300);
        }
      }
    }
    // Prom: еквайринг Пром-оплати 1,7 % (виплата на рахунок ФОП) і частка продавця за «Дешеву доставку» (10 грн від 200, 30 грн від 700)
    if (!cancelled && o.source_id === S.prom && String(o.created_at || "") >= PROM_X_SINCE) {
      const paid = (o.payments || []).filter((x) => x.status === "paid" && /evopay|пром-?оплата|prom-?pay/i.test(payName[x.payment_method_id] || "")).reduce((q, x) => q + Number(x.amount || 0), 0);
      if (paid > 0) { want.push({ key: "Пром-оплата 1,7 %", amount: r2(paid * 0.017) }); prom.pay = (prom.pay || 0) + 1; }
      if (/деш[её]вая доставка|дешева доставка/i.test(String(o.manager_comment || ""))) {
        const g = Number(o.grand_total) || 0, d = g >= 700 ? 30 : g >= 200 ? 10 : 0;
        if (d) { want.push({ key: "Дешева доставка Prom (частка продавця)", amount: d }); prom.ship = (prom.ship || 0) + 1; }
      }
      if (DRY) console.log("PX #" + o.id + " сума " + o.grand_total + " | оплати " + JSON.stringify((o.payments || []).map((x) => [x.payment_method, x.payment_method_id, x.description, x.amount, x.status])) + " | дешева доставка: " + /деш[её]в/i.test(String(o.manager_comment || "")));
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
  log.prom = prom; log.epi = epi; log.kasta = kas;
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
