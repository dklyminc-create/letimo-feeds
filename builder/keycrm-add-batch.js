"use strict";
// 12.12.2026: партія KidOpt (рахунок №30581): позиції з _data/kidopt-30581.json → _diag/keycrm-add-batch.json
const fs = require("fs"), path = require("path");
const KEY = String(process.env.KEYCRM_API_KEY || "").trim();
const B = "https://openapi.keycrm.app/v1";
const H = { Authorization: "Bearer " + KEY, Accept: "application/json", "Content-Type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WH = 1, CAT = undefined;
const ITEMS = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "_data", "kidopt-30581.json"), "utf8")).items;
async function call(method, url, body) {
  for (let a = 0; a < 3; a++) {
    const r = await fetch(B + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429) { await sleep(5000); continue; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t.slice(0, 300); }
    await sleep(1100); return { status: r.status, body: j };
  }
}
async function offer(sku) { const r = await call("GET", "/offers?filter[sku]=" + encodeURIComponent(sku)); return ((r.body && r.body.data) || []).find((o) => o.sku === sku); }
const pick = (o) => o && ({ id: o.id, sku: o.sku, barcode: o.barcode, price: o.price, purchased_price: o.purchased_price, qty: o.quantity, reserve: o.in_reserve });
(async () => {
  if (!KEY) throw new Error("немає ключа");
  const log = { at: new Date().toISOString(), items: [] };
  // режим «виправити залишок»: виставити точну кількість (не додавати), якщо зараз менше
  if (process.env.MODE === "price") { // 29.11.2026 14:16 Дмитро: «став по 3350»
    const offs = []; for (const it of ITEMS) { const o = await offer(it.sku); if (o) offs.push({ id: o.id, sku: o.sku, price: it.price }); }
    log.update = await call("PUT", "/offers", { offers: offs }); await sleep(3000);
    for (const it of ITEMS) log.items.push({ sku: it.sku, after: pick(await offer(it.sku)) });
    fs.writeFileSync(path.join(__dirname, "..", "_diag", "keycrm-add-batch.json"), JSON.stringify(log, null, 1));
    console.log(JSON.stringify(log)); return;
  }
  if (process.env.MODE === "barcode") { // 12.12.2026 Дмитро: штрихкоди з бирок (EAN-13 2001212…) + опис товару
    for (const it of ITEMS) {
      const o = await offer(it.sku); const e = { sku: it.sku, before: pick(o) };
      if (o) {
        e.offer = (await call("PUT", "/offers", { offers: [{ id: o.id, sku: o.sku, barcode: it.ean }] })).status;
        if (o.product_id) e.product = (await call("PUT", "/products/" + o.product_id, { barcode: it.ean, description: "Партія KidOpt, рах. №30581 від 08.12.2026" })).status;
      }
      log.items.push(e);
    }
    await sleep(3000);
    for (const e of log.items) e.after = pick(await offer(e.sku));
    const ok = log.items.filter((e) => e.after && e.after.barcode === ITEMS.find((i) => i.sku === e.sku).ean).length;
    console.log("KCLOG barcode ok=" + ok + "/" + ITEMS.length + " " + JSON.stringify(log.items.filter((e) => !(e.after && e.after.barcode === ITEMS.find((i) => i.sku === e.sku).ean)).map((e) => [e.sku, e.offer, e.product, e.after && e.after.barcode])));
    return;
  }
  if (process.env.MODE === "sales30") { // 13.12.2026: продажі за 30 днів для плану масштабування (лише читання)
    const since = Date.now() - 31 * 864e5; const rows = [];
    for (let p = 1; p <= 12; p++) {
      const r = await call("GET", "/order?limit=50&page=" + p + "&include=products&sort=-id");
      const d = (r.body && r.body.data) || []; if (!d.length) break;
      for (const o of d) { const t = Date.parse(o.created_at); if (t < since) { p = 99; break; }
        rows.push({ id: o.id, src: o.source_id, st: o.status_group_id, paid: o.payment_status, total: o.grand_total, day: o.created_at.slice(0, 10), items: (o.products || []).map((x) => [x.sku, x.name, x.quantity, x.price_sold || x.price, x.purchased_price]) }); }
    }
    fs.mkdirSync(path.join(__dirname, "..", "_diag"), { recursive: true });
    fs.writeFileSync(path.join(__dirname, "..", "_diag", "sales30.json"), JSON.stringify(rows));
    console.log("KCLOG sales30 n=" + rows.length);
    const agg = (f) => { const m = {}; for (const o of rows) for (const it of o.items) { const k = f(o, it); if (!k) continue; const e = m[k] || (m[k] = [0, 0, 0, 0]); e[0] += +it[2] || 0; e[1] += (+it[3] || 0) * (+it[2] || 0); e[2] += (+it[4] || 0) * (+it[2] || 0); e[3]++; } return Object.entries(m).sort((a, b) => b[1][1] - a[1][1]); };
    const ok = (o) => o.st !== 6; // група «Скасовано» відсіюємо нижче за кодом групи
    const grp = {}; for (const o of rows) grp[o.st] = (grp[o.st] || 0) + 1;
    console.log("KCLOG s30 groups " + JSON.stringify(grp));
    for (const g of Object.keys(grp)) {
      const sub = rows.filter((o) => String(o.st) === g); const bySrc = {}; for (const o of sub) { const e = bySrc[o.src] || (bySrc[o.src] = [0, 0]); e[0]++; e[1] += +o.total || 0; }
      console.log("KCLOG s30 g" + g + " bySrc " + JSON.stringify(bySrc));
    }
    const pre = (sku) => String(sku || "").split("-")[0] || "?";
    const brand = agg((o, it) => (o.st === 6 ? null : pre(it[0])));
    console.log("KCLOG s30 brand " + JSON.stringify(brand.slice(0, 30)));
    const prod = agg((o, it) => (o.st === 6 ? null : String(it[1] || it[0]).slice(0, 70)));
    console.log("KCLOG s30 top " + JSON.stringify(prod.slice(0, 45)));
    const day = {}; for (const o of rows) { if (o.st === 6) continue; const e = day[o.day] || (day[o.day] = [0, 0]); e[0]++; e[1] += +o.total || 0; }
    console.log("KCLOG s30 days " + JSON.stringify(day));
    return;
  }
  if (process.env.MODE === "fin60") { // 13.12.2026: фінмодель LETIMO — замовлення по джерелах/статусах із собівартістю (лише читання); FIN_DAYS — вікно в днях
    const since = Date.now() - (+process.env.FIN_DAYS || 61) * 864e5; const rows = [];
    const src = await call("GET", "/order/source?limit=50"); const srcN = {}; for (const x of ((src.body && src.body.data) || [])) srcN[x.id] = x.name;
    const sts = await call("GET", "/order/status?limit=50"); const stN = {}; for (const x of ((sts.body && sts.body.data) || [])) stN[x.id] = [x.name, x.group_id];
    console.log("KCLOG fin src " + JSON.stringify(srcN));
    console.log("KCLOG fin st " + JSON.stringify(stN));
    for (let p = 1; p <= 60; p++) {
      const r = await call("GET", "/order?limit=50&page=" + p + "&include=products,shipping,payments,tags&sort=-id");
      const d = (r.body && r.body.data) || []; if (!d.length) break;
      if (d.every((o) => Date.parse(o.created_at) < since)) break; // уся сторінка старша за вікно — далі лише старіші
      for (const o of d) { const t = Date.parse(o.created_at); if (t < since) continue; // перенесені з SalesDrive мають старі дати серед нових id
        const its = (o.products || []);
        rows.push({ id: o.id, src: srcN[o.source_id] || o.source_id, st: o.status_id, g: o.status_group_id, day: o.created_at.slice(0, 10), total: +o.grand_total || 0, disc: +o.discount_amount || 0, ship: +o.shipping_price || 0,
          tags: (o.tags || []).map((x) => x.name).join("/"), paid: o.payment_status, pm: (o.payments || []).map((x) => x.payment_method && x.payment_method.name || x.payment_method_id).join("/"),
          q: its.reduce((a, x) => a + (+x.quantity || 0), 0), rev: its.reduce((a, x) => a + (+x.price_sold || +x.price || 0) * (+x.quantity || 0), 0),
          cogs: its.reduce((a, x) => a + (+x.purchased_price || 0) * (+x.quantity || 0), 0), nocost: its.filter((x) => !(+x.purchased_price > 0)).length, n: its.length,
          sku: its.map((x) => String(x.sku || "").split("-")[0]).join(",") });
      }
    }
    console.log("KCLOG fin n=" + rows.length + " from " + (rows.length ? rows[rows.length - 1].day : "-"));
    const key = (o) => o.src + "|" + o.g;
    const m = {}; for (const o of rows) { const e = m[key(o)] || (m[key(o)] = { n: 0, total: 0, rev: 0, cogs: 0, nocostOrders: 0, drop: 0, ship: 0, disc: 0 }); e.n++; e.total += o.total; e.rev += o.rev; e.cogs += o.cogs; e.ship += o.ship; e.disc += o.disc; if (o.nocost) e.nocostOrders++; if (/дроп/i.test(o.tags)) e.drop++; }
    for (const [k, e] of Object.entries(m).sort()) console.log("KCLOG fin agg " + k + " " + JSON.stringify(Object.fromEntries(Object.entries(e).map(([a, b]) => [a, Math.round(b)]))));
    const pm = {}; for (const o of rows) { const k = o.src + "|" + (o.pm || "-"); pm[k] = (pm[k] || 0) + 1; } console.log("KCLOG fin pm " + JSON.stringify(pm));
    const mon = {}; for (const o of rows) { const k = o.day.slice(0, 7) + "|" + o.g; const e = mon[k] || (mon[k] = [0, 0]); e[0]++; e[1] += Math.round(o.total); } console.log("KCLOG fin month " + JSON.stringify(mon));
    const sample = rows.filter((o) => o.nocost).slice(0, 15).map((o) => [o.id, o.src, o.g, o.sku]); console.log("KCLOG fin nocost " + JSON.stringify(sample));
    return;
  }
  if (process.env.MODE === "restock") { // 13.12.2026: темп продажів × залишки для дозамовлення (лише читання)
    const since = Date.parse("2026-11-25T00:00:00+02:00"); const sold = {}, canc = {};
    for (let p = 1; p <= 14; p++) {
      const r = await call("GET", "/order?limit=50&page=" + p + "&include=products&sort=-id");
      const d = (r.body && r.body.data) || []; if (!d.length) break;
      for (const o of d) { const t = Date.parse(o.created_at); if (t < since) { p = 99; break; }
        const m = o.status_group_id === 6 ? canc : sold;
        for (const x of o.products || []) { const k = x.sku || ("?" + x.name); const e = m[k] || (m[k] = { n: 0, name: x.name, pr: +(x.price_sold || x.price) || 0, src: {} }); e.n += +x.quantity || 0; e.src[o.source_id] = (e.src[o.source_id] || 0) + (+x.quantity || 0); } }
    }
    const st = {}; let pages = 0;
    for (let p = 1; p <= 80; p++) { const r = await call("GET", "/offers/stocks?limit=50&page=" + p); const d = (r.body && r.body.data) || []; pages = p; if (!d.length) break;
      for (const o of d) st[o.sku] = [+o.quantity || 0, +o.reserve || 0]; if (d.length < 50) break; }
    const days = (Date.now() - since) / 864e5;
    const rows = Object.entries(sold).map(([k, e]) => { const s = st[k] || [null, null]; const cn = canc[k] ? canc[k].n : 0; return [k, e.name.slice(0, 48), e.n, cn, s[0], s[1], e.pr, s[0] == null ? null : Math.round((s[0] - (s[1] || 0)) / (e.n / days))]; })
      .sort((a, b) => b[2] - a[2]);
    console.log("KCLOG rs meta days=" + days.toFixed(1) + " skus=" + rows.length + " stockPages=" + pages + " stockSkus=" + Object.keys(st).length);
    for (let i = 0; i < rows.length; i += 12) console.log("KCLOG rs " + i + " " + JSON.stringify(rows.slice(i, i + 12)));
    return;
  }
  if (process.env.MODE === "rs2") { // 13.12.2026: залишок і тип (склад/дроп) для хітів без запису складу (лише читання)
    const skus = ["TALVI-02802-83679","TALVI-02403-84964","TALVI-02403-84674","DR-2106","TALVI-02579-89067","TALVI-02425-85267","TALVI-03263-88210","TALVI-02802-87999","TALVI-02802-86257","TALVI-02579-94912","LT3536451","LT84183998","DR-1959-104"];
    const out = [];
    for (const k of skus) { const r = await call("GET", "/offers?include=product&filter[sku]=" + encodeURIComponent(k)); const o = ((r.body && r.body.data) || []).find((x) => x.sku === k);
      out.push(o ? [k, o.quantity, o.in_reserve, o.price, o.purchased_price, o.product && o.product.name && o.product.name.slice(0, 30), o.product && o.product.category_id] : [k, "нема"]); }
    console.log("KCLOG rs2 " + JSON.stringify(out));
    const wh = await call("GET", "/warehouses?limit=50"); console.log("KCLOG rs2 wh " + JSON.stringify(((wh.body && wh.body.data) || []).map((w) => [w.id, w.name])));
    return;
  }
  if (process.env.MODE === "rs3") { // 13.12.2026: власний склад хітів за назвою (лише читання)
    const all = [];
    for (let p = 1; p <= 40; p++) { const r = await call("GET", "/offers?limit=50&include=product&page=" + p); if (p === 1) console.log("KCLOG rs3 st=" + r.status + " " + JSON.stringify(r.body).slice(0, 200)); const d = (r.body && r.body.data) || []; if (!d.length) break;
      for (const x of d) all.push([(x.product && x.product.name) || x.sku, [[x.sku, x.quantity, x.in_reserve]]]); if (d.length < 50) break; }
    console.log("KCLOG rs3 products=" + all.length);
    const re = /вушанк|сатурн|освін|фінн|мімі|apawwa|тренд|аполло|леопард|мамонт|муфт|шерон|лойл|санчо|тедді/i;
    const hit = all.filter((x) => re.test(x[0]) && (x[1][0][1] || x[1][0][2])).map((x) => [x[0].slice(0, 42), x[1].filter((o) => o[1] || o[2]).map((o) => o.join(":")).join(" "), x[1].length]);
    for (let i = 0; i < hit.length; i += 10) console.log("KCLOG rs3 " + JSON.stringify(hit.slice(i, i + 10)));
    return;
  }
  if (process.env.MODE === "pj") { // 13.12.2026: які адреси фото піжам живі (лише читання)
    const ids = [["40","33642157765190","72be525f7c"],["35","16184898865866","bed5e0badc"]];
    for (const [n, id, h] of ids) for (const u of ["https://letimo.com.ua/content/images/" + n + "/" + id + "_+" + h + ".png", "https://letimo.com.ua/content/images/" + n + "/" + id + "_%2B" + h + ".png",
      "https://cdn.horoshop.ua/19765d356c674214affac052314b5592/content/images/" + n + "/800x1000l80nn0/" + id + ".png", "https://letimo.com.ua/content/images/" + n + "/800x1000l80nn0/" + id + ".png",
      "https://cdn.horoshop.ua/19765d356c674214affac052314b5592/content/images/" + n + "/1440x1800l80mc0/" + id + ".png", "https://cdn.horoshop.ua/19765d356c674214affac052314b5592/content/images/" + n + "/" + id + "_+" + h + ".png"]) {
      try { const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0", Range: "bytes=0-1023" } }); console.log("KCLOG pj " + r.status + " " + r.headers.get("content-type") + " " + u.replace(/^https:\/\/[^/]+/, (m) => m.slice(8, 20))); } catch (e) { console.log("KCLOG pj ERR " + u); }
    }
    return;
  }
  if (process.env.MODE === "lt58") { // 13.12.2026: LETIMO 047-048, 058-062 у KeyCRM (лише читання)
    const out = [];
    for (const k of ["LETIMO-095","LETIMO-058","LETIMO-059","LETIMO-060","LETIMO-061","LETIMO-062"]) { const r = await call("GET", "/offers?include=product&filter[sku]=" + k); const o = ((r.body && r.body.data) || []).find((x) => x.sku === k);
      out.push(o ? [k, o.product && o.product.name, o.quantity, o.in_reserve, o.price, o.purchased_price, (o.properties || []).map((p) => p.value).join("/")] : [k, "нема"]); }
    console.log("KCLOG lt58 " + JSON.stringify(out));
    return;
  }
  if (process.env.MODE === "lt58fix") { // 13.12.2026 Дмитро: сірий флісовий костюм — комір-стійка, не капюшон (виправити назву в KeyCRM)
    const skus = ["LETIMO-058","LETIMO-059","LETIMO-060","LETIMO-095","LETIMO-061","LETIMO-062"]; const seen = {}; const res = [];
    for (const k of skus) { const r = await call("GET", "/offers?include=product&filter[sku]=" + k); const o = ((r.body && r.body.data) || []).find((x) => x.sku === k);
      if (!o || !o.product) { res.push([k, "нема"]); continue; } const pid = o.product_id || o.product.id; const nm = o.product.name;
      if (!seen[pid] && /з капюшоном/.test(nm)) { const nn = nm.replace("з капюшоном", "з коміром-стійкою"); const u = await call("PUT", "/products/" + pid, { name: nn }); seen[pid] = u.status; }
      res.push([k, pid, nm]); }
    await sleep(3000); const after = [];
    for (const k of skus) { const r = await call("GET", "/offers?include=product&filter[sku]=" + k); const o = ((r.body && r.body.data) || []).find((x) => x.sku === k); after.push([k, o && o.product && o.product.name, o && o.quantity, o && o.price]); }
    console.log("KCLOG fix put " + JSON.stringify(seen)); console.log("KCLOG fix before " + JSON.stringify(res)); console.log("KCLOG fix after " + JSON.stringify(after));
    return;
  }
  if (process.env.MODE === "fisc") { // 13.12.2026: діагностика фіскалізації оплат сайту (лише читання)
    const pm = await call("GET", "/order/payment-method?limit=50");
    console.log("KCLOG fisc methods " + JSON.stringify(((pm.body && pm.body.data) || []).map((m) => [m.id, m.name])));
    const src = await call("GET", "/order/source?limit=50");
    console.log("KCLOG fisc sources " + JSON.stringify(((src.body && src.body.data) || []).map((s) => [s.id, s.name])));
    const rows = [];
    for (let p = 1; p <= 3; p++) {
      const r = await call("GET", "/order?limit=50&page=" + p + "&include=payments&sort=-id");
      for (const o of ((r.body && r.body.data) || [])) rows.push([o.id, o.source_id, o.payment_status, (o.payments || []).map((x) => [x.payment_method_id, x.payment_method, x.status, x.amount, x.fiscal_status, x.fiscalized_at])]);
    }
    const one = await call("GET", "/order/348?include=payments");
    console.log("KCLOG fisc o348keys " + JSON.stringify(Object.keys(one.body || {})) + " pay=" + JSON.stringify((one.body && one.body.payments) || []).slice(0, 1500));
    console.log("KCLOG fisc orders " + JSON.stringify(rows));
    return;
  }
  if (process.env.MODE === "timi") { // 12.12.2026: аудит Тімі (лише читання) — усі офери KeyCRM
    const all = []; for (let pg = 1; pg < 60; pg++) { const r = await call("GET", "/offers?limit=50&page=" + pg + "&include=product"); const d = (r.body && r.body.data) || []; all.push(...d); if (d.length < 50) break; }
    const t = all.filter((o) => /^4820000/.test(String(o.sku || "")) || /timi|тімі/i.test(JSON.stringify(o.product || {}).slice(0, 400)));
    console.log("KCLOG timi total=" + all.length + " " + JSON.stringify(t.map((o) => ({ sku: o.sku, bc: o.barcode, q: o.quantity, r: o.in_reserve, p: o.price, pp: o.purchased_price, n: o.product && o.product.name }))));
    return;
  }
  if (process.env.MODE === "dr1842") { // 12.12.2026 14:25 Дмитро: чорний Тренд на флісі — рівно 1 шт. на складі
    const o = await offer("DR-1842-F"); const b = pick(o);
    if (o && Number(o.quantity) !== 1) log.stock = await call("PUT", "/offers/stocks", { warehouse_id: WH, stocks: [{ sku: "DR-1842-F", quantity: 1 }] });
    await sleep(3000); console.log("KCLOG dr1842 before=" + JSON.stringify(b) + " put=" + JSON.stringify(log.stock || null) + " after=" + JSON.stringify(pick(await offer("DR-1842-F")))); return;
  }
  if (process.env.MODE === "check") { // 12.12.2026: звірка залишків партії з KeyCRM (лише читання)
    const rows = [];
    for (const it of ITEMS) { const o = await offer(it.sku); rows.push({ sku: it.sku, want: it.qty, qty: o ? o.quantity : null, reserve: o ? o.in_reserve : null, ean: o ? o.barcode === it.ean : false, price: o ? o.price : null, wantPrice: it.price }); }
    let st = null; try { const ids = rows.map((r) => r.sku); st = (await call("GET", "/offers/stocks?filter[details]=true&limit=50&filter[sku]=" + encodeURIComponent(ids.slice(0, 50).join(",")))).body; } catch (e) { st = String(e); }
    console.log("KCLOG check " + JSON.stringify(rows)); console.log("KCLOG stocks " + JSON.stringify(st).slice(0, 6000)); return;
  }
  if (process.env.MODE === "fix") {
    const fix = [];
    for (const it of ITEMS) { const o = await offer(it.sku); log.items.push({ sku: it.sku, before: pick(o) }); if (o && (Number(o.quantity) || 0) < it.qty) fix.push({ sku: it.sku, quantity: it.qty }); }
    if (fix.length) log.stock = await call("PUT", "/offers/stocks", { warehouse_id: WH, stocks: fix });
    log.stocksSent = fix; await sleep(5000);
    for (const e of log.items) e.after = pick(await offer(e.sku));
    fs.writeFileSync(path.join(__dirname, "..", "_diag", "keycrm-add-batch.json"), JSON.stringify(log, null, 1));
    console.log(JSON.stringify(log)); return;
  }
  const stocks = [];
  for (const it of ITEMS) {
    const ex = await offer(it.sku);
    const e = { sku: it.sku, before: pick(ex) };
    if (!ex) {
      const r = await call("POST", "/products", { name: it.name, sku: it.sku, barcode: it.sku.replace(/[^A-Za-z0-9]/g, ""), price: it.price, purchased_price: it.purchased_price, currency_code: "UAH", category_id: CAT, description: "MagBaby, продаж у бутику 11.12.2026" });
      e.create = { status: r.status, id: r.body && r.body.id, err: r.status >= 300 ? r.body : undefined };
      stocks.push({ sku: it.sku, quantity: it.qty });
    } else {
      // уже є в KeyCRM — ціну/закупку оновлюємо, кількість додаємо до наявної
      e.update = await call("PUT", "/offers", { offers: [{ id: ex.id, sku: ex.sku, price: it.price, purchased_price: it.purchased_price, barcode: ex.barcode || it.sku.replace(/[^A-Za-z0-9]/g, "") }] });
      stocks.push({ sku: it.sku, quantity: (Number(ex.quantity) || 0) + it.qty });
    }
    log.items.push(e);
  }
  log.stock = await call("PUT", "/offers/stocks", { warehouse_id: WH, stocks });
  log.stocksSent = stocks;
  for (const e of log.items) e.after = pick(await offer(e.sku));
    console.log("KCLOG " + JSON.stringify(log.items.map((e) => [e.sku, e.create && e.create.status, e.after && e.after.qty, e.after && e.after.price])) + " STOCK " + JSON.stringify(log.stock && log.stock.status));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
