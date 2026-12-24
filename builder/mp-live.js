"use strict";
// 13.12.2026 (Дмитро: «перевір, чи всі розміщені товари справді продаються на маркетплейсах»).
// Лише читання: статуси карток у кабінетах Prom / Rozetka / Kasta / Епіцентр через їхні API.
// MODE=probe — показати структуру відповідей; MODE=full — пройти всі картки й зібрати статуси.
const fs = require("fs"), path = require("path");
const MODE = process.env.MODE || "probe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cut = (o, n = 1500) => JSON.stringify(o).slice(0, n);
async function get(url, headers) {
  for (let a = 0; a < 4; a++) {
    const r = await fetch(url, { headers });
    if (r.status === 429 || r.status >= 500) { await sleep(3000 * (a + 1)); continue; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = { _text: t.slice(0, 300) }; }
    return { s: r.status, j };
  }
  return { s: 0, j: {} };
}
const P = { Authorization: "Bearer " + (process.env.PROM_API_TOKEN || ""), Accept: "application/json" };
const K = { Authorization: process.env.KASTA_API_TOKEN || "", Accept: "application/json" };
const EP = { Authorization: "Bearer " + (process.env.EPICENTR_TOKEN || ""), Accept: "application/json" };
async function rzToken() {
  if (process.env.ROZETKA_API_TOKEN) return process.env.ROZETKA_API_TOKEN;
  const r = await fetch("https://api-seller.rozetka.com.ua/sites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: process.env.ROZETKA_LOGIN, password: Buffer.from(process.env.ROZETKA_PASSWORD || "").toString("base64") }) });
  const j = await r.json(); return j.content && j.content.access_token;
}
const tally = (m, k) => (m[k] = (m[k] || 0) + 1);
(async () => {
  const out = {};
  if (MODE === "probe") {
    for (const [n, u, h] of [["prom", "https://my.prom.ua/api/v1/products/list?limit=2", P],
      ["kasta", "https://hub.kasta.ua/api/products/list", K], ["kasta2", "https://hub.kasta.ua/api/products/list?page=2", K],
      ["epi1", "https://merchant-api.epicentrm.com.ua/v1/offers?page=1", EP], ["epi2", "https://merchant-api.epicentrm.com.ua/v2/offers?page=1", EP],
      ["epi3", "https://merchant-api.epicentrm.com.ua/v2/pim/products?page=1", EP], ["epi4", "https://merchant-api.epicentrm.com.ua/v1/products?page=1", EP]]) {
      const r = await get(u, h); const j = r.j || {};
      const arr = Object.values(j).find((v) => Array.isArray(v)) || (Array.isArray(j) ? j : []);
      console.log("MPLOG probe " + n + " HTTP " + r.s + " keys=" + Object.keys(j).join(",") + " n=" + arr.length + " meta=" + cut(Object.fromEntries(Object.entries(j).filter(([k, v]) => !Array.isArray(v))), 400));
      if (arr[0]) console.log("MPLOG probe " + n + " item " + cut(arr[0]));
    }
    const t = await rzToken();
    const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
    for (const u of ["/goods/all?page=1", "/items/search?page=1"]) {
      const r = await get("https://api-seller.rozetka.com.ua" + u, RH); const c = (r.j && r.j.content) || {};
      const arr = c.items || c.goods || c.data || [];
      console.log("MPLOG probe rozetka " + u + " HTTP " + r.s + " ckeys=" + Object.keys(c).join(",") + " n=" + arr.length + " meta=" + cut(c._meta || c.meta || {}, 300));
      if (arr[0]) console.log("MPLOG probe rozetka item " + cut(arr[0], 2500));
    }
    return;
  }
  if (MODE === "full") {
    const T0 = Date.now();
    { const st = {}, bad = {}, ex = [], brand = {}; let last = 0, n = 0;
      for (let g = 0; g < 400; g++) {
        const r = await get("https://my.prom.ua/api/v1/products/list?limit=100" + (last ? "&last_id=" + last : ""), P);
        const a = (r.j && r.j.products) || []; if (!a.length) break;
        for (const p of a) { n++; tally(st, p.status + "|" + p.presence);
          if (p.presence === "available" && p.status !== "on_display") { tally(bad, p.status); if (ex.length < 25) ex.push([p.sku, p.status, String(p.name).slice(0, 60)]); tally(brand, String(p.sku || "").split("-")[0]); } }
        last = a[a.length - 1].id; if (a.length < 100) break; await sleep(250);
      }
      console.log("MPLOG prom n=" + n + " статуси " + JSON.stringify(st));
      console.log("MPLOG prom В_НАЯВНОСТІ_АЛЕ_НЕ_ПОКАЗУЄТЬСЯ " + JSON.stringify(bad) + " за_префіксом " + JSON.stringify(brand));
      console.log("MPLOG prom приклади " + JSON.stringify(ex)); }
    { const st = {}, ex = [], brand = {}; let cur = null, n = 0; const seen = new Set();
      for (let g = 0; g < 300; g++) {
        const r = await get("https://hub.kasta.ua/api/products/list" + (cur ? "?cursor=" + cur : ""), K);
        const a = (r.j && r.j.items) || []; if (!a.length) break; let fresh = 0;
        for (const p of a) { if (seen.has(p.unique_sku_id)) continue; seen.add(p.unique_sku_id); fresh++; n++; tally(st, p.status || "-");
          const s = String(p.status || ""); if ((p.total_stock > 0 || p.supplier_stock > 0) && !/SitePublished/.test(s)) { if (ex.length < 25) ex.push([p.code, p.size, s, String(p.name_uk).slice(0, 50)]); tally(brand, p.brand); } }
        if (!fresh || !r.j.cursor || r.j.cursor === cur) break; cur = r.j.cursor; await sleep(250);
      }
      console.log("MPLOG kasta n=" + n + " статуси " + JSON.stringify(st));
      console.log("MPLOG kasta є_залишок_але_не_опубліковано за_брендом " + JSON.stringify(brand) + " приклади " + JSON.stringify(ex)); }
    { const t = await rzToken(); const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
      const up = {}, sell = {}, bl = {}, er = {}, ex = [], brand = {}; let n = 0, pages = 1;
      for (let pg = 1; pg <= pages && pg <= 700; pg++) {
        const r = await get("https://api-seller.rozetka.com.ua/items/search?page=" + pg + "&pageSize=100&per-page=100", RH);
        const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break;
        for (const p of a) { n++; tally(up, p.upload_status_title || p.upload_status); tally(sell, (p.available ? "є" : "нема") + "|" + p.rz_sell_status + "|" + p.rz_status);
          (p.blocked_reason || []).forEach((b) => tally(bl, typeof b === "string" ? b : JSON.stringify(b).slice(0, 80))); if (p.error_reason) tally(er, String(p.error_reason).slice(0, 100));
          const live = p.rz_status === 1 || p.rz_sell_status === "available" || p.rz_sell_status === 1;
          if (p.available && !live) { tally(brand, p.price_producer_name); if (ex.length < 25) ex.push([p.article, p.upload_status_title, p.rz_status, p.rz_sell_status, String(p.error_reason || "").slice(0, 60), String(p.name_ua).slice(0, 50)]); } }
        if (Date.now() - T0 > 30 * 60e3) { console.log("MPLOG rozetka зупинено за часом на сторінці " + pg); break; }
        await sleep(200);
      }
      console.log("MPLOG rozetka n=" + n + " з " + pages + " стор. upload " + JSON.stringify(up));
      console.log("MPLOG rozetka наявність|sell|rz " + JSON.stringify(sell));
      console.log("MPLOG rozetka блок " + JSON.stringify(bl) + " помилки " + JSON.stringify(er));
      console.log("MPLOG rozetka є_у_нас_але_не_продається за_брендом " + JSON.stringify(brand));
      console.log("MPLOG rozetka приклади " + JSON.stringify(ex)); }
    return;
  }
  // 14.12.2026: MODE=find — знайти конкретну модель у кабінетах (лише читання). FIND_IDS — id/артикули через кому, FIND_NAME — фрагмент назви.
  if (MODE === "find") {
    const ids = new Set(String(process.env.FIND_IDS || "").split(",").map((s) => s.trim()).filter(Boolean));
    const nm = String(process.env.FIND_NAME || "").toLowerCase();
    const hit = (vals, name) => vals.some((v) => ids.has(String(v))) || (nm && String(name || "").toLowerCase().includes(nm));
    { let last = 0, n = 0, f = 0;
      for (let g = 0; g < 400; g++) {
        const r = await get("https://my.prom.ua/api/v1/products/list?limit=100" + (last ? "&last_id=" + last : ""), P);
        const a = (r.j && r.j.products) || []; if (!a.length) break;
        for (const p of a) { n++; if (hit([p.sku, p.external_id, p.id], p.name)) { f++; console.log("MPLOG find prom " + JSON.stringify({ id: p.id, sku: p.sku, ext: p.external_id, status: p.status, presence: p.presence, qty: p.quantity_in_stock, price: p.price, name: String(p.name).slice(0, 70) })); } }
        last = a[a.length - 1].id; if (a.length < 100) break; await sleep(200);
      }
      console.log("MPLOG find prom переглянуто " + n + " знайдено " + f); }
    { let cur = null, n = 0, f = 0; const seen = new Set();
      for (let g = 0; g < 300; g++) {
        const r = await get("https://hub.kasta.ua/api/products/list" + (cur ? "?cursor=" + cur : ""), K);
        const a = (r.j && r.j.items) || []; if (!a.length) break; let fresh = 0;
        for (const p of a) { if (seen.has(p.unique_sku_id)) continue; seen.add(p.unique_sku_id); fresh++; n++;
          if (hit([p.code, p.unique_sku_id, p.supplier_code, p.sku], p.name_uk)) { f++; console.log("MPLOG find kasta " + JSON.stringify({ code: p.code, size: p.size, status: p.status, stock: p.total_stock, sstock: p.supplier_stock, price: p.new_price ?? p.price, link: p.site_url, name: String(p.name_uk).slice(0, 70) })); } }
        if (!fresh || !r.j.cursor || r.j.cursor === cur) break; cur = r.j.cursor; await sleep(200);
      }
      console.log("MPLOG find kasta переглянуто " + n + " знайдено " + f); }
    { const t = await rzToken(); const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
      let pages = 1, n = 0, f = 0;
      for (let pg = 1; pg <= pages && pg <= 300; pg++) {
        const r = await get("https://api-seller.rozetka.com.ua/goods/all?page=" + pg, RH);
        const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break;
        for (const p of a) { n++; if (hit([p.article, p.price_offer_id, p.id, p.rz_item_id], p.name_ua)) { f++; console.log("MPLOG find rozetka " + JSON.stringify({ article: p.article, offer: p.price_offer_id, upload: p.upload_status_title, mod: p.moderation_status, stock: p.stock_quantity, price: p.price, link: p.url, blocked: (p.blocked_reason || []).map((b) => JSON.stringify(b).slice(0, 120)), err: String(p.error_reason || "").slice(0, 150), name: String(p.name_ua).slice(0, 70) })); } }
        await sleep(120);
      }
      console.log("MPLOG find rozetka переглянуто " + n + " знайдено " + f); }
    return;
  }
  if (MODE === "rz") {
    const t = await rzToken(); const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
    { const up = {}, sell = {}, bl = {}, er = {}, ex = [], brand = {}; let n = 0, pages = 1;
      for (let pg = 1; pg <= pages && pg <= 700; pg++) {
        const r = await get("https://api-seller.rozetka.com.ua/items/search?page=" + pg, RH);
        const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break;
        if (pg === 1) console.log("MPLOG rz items keys " + Object.keys(a[0]).join(","));
        for (const p of a) { n++; tally(up, p.upload_status_title); tally(sell, (p.available ? "є" : "нема") + "|" + p.rz_sell_status + "|" + p.rz_status);
          (p.blocked_reason || []).forEach((b) => tally(bl, typeof b === "string" ? b : JSON.stringify(b).slice(0, 80))); if (p.error_reason) tally(er, String(p.error_reason).slice(0, 120));
          if (p.available && !(p.rz_status === 1)) { tally(brand, p.price_producer_name); if (ex.length < 30) ex.push([p.article, p.upload_status_title, p.rz_status, p.rz_sell_status, String(p.error_reason || "").slice(0, 70), String(p.name_ua).slice(0, 45)]); } }
        await sleep(120);
      }
      console.log("MPLOG rz items n=" + n + " upload " + JSON.stringify(up));
      console.log("MPLOG rz items наявність|sell|rz " + JSON.stringify(sell));
      console.log("MPLOG rz items блок " + JSON.stringify(bl) + " помилки " + JSON.stringify(er));
      console.log("MPLOG rz items є_у_нас_але_rz_status≠1 за_брендом " + JSON.stringify(brand));
      console.log("MPLOG rz items приклади " + JSON.stringify(ex)); }
    { const ms = {}, ex = []; let n = 0, pages = 1, stockNoUrl = 0;
      for (let pg = 1; pg <= pages && pg <= 300; pg++) {
        const r = await get("https://api-seller.rozetka.com.ua/goods/all?page=" + pg, RH);
        const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break;
        for (const p of a) { n++; tally(ms, "mod" + p.moderation_status + "|" + (p.stock_quantity > 0 ? "склад>0" : "0") + "|" + (p.url ? "url" : "без_url"));
          if (p.stock_quantity > 0 && p.moderation_status !== 0 && ex.length < 25) ex.push([p.article, p.moderation_status, String(p.name_ua).slice(0, 50)]); }
        await sleep(120);
      }
      console.log("MPLOG rz goods n=" + n + " " + JSON.stringify(ms));
      console.log("MPLOG rz goods приклади_модерація≠0_з_залишком " + JSON.stringify(ex)); }
    return;
  }
  if (MODE === "rz2") {
    const t = await rzToken(); const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
    const st = {}, br = {}, bl = {}, er = {}, ex = []; let pages = 1, n = 0;
    for (let pg = 1; pg <= pages && pg <= 300; pg++) {
      const r = await get("https://api-seller.rozetka.com.ua/goods/all?page=" + pg, RH);
      const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break;
      for (const p of a) { if (!(p.stock_quantity > 0) || p.url) continue; n++;
        tally(st, p.upload_status_title + "|photo" + p.photo_upload_status + "|blk" + (p.blocked_reason || []).length + "|" + (p.error_type || "-"));
        tally(br, p.price_producer_name); (p.blocked_reason || []).forEach((b) => tally(bl, JSON.stringify(b).slice(0, 120))); if (p.error_reason) tally(er, String(p.error_reason).slice(0, 140));
        if (ex.length < 20) ex.push([p.article, p.upload_status_title, (p.photo || []).length, String(p.error_reason || "").slice(0, 80), String(p.name_ua).slice(0, 50)]); }
      await sleep(120);
    }
    console.log("MPLOG rz2 склад>0_без_сторінки n=" + n + " статус " + JSON.stringify(st));
    console.log("MPLOG rz2 бренди " + JSON.stringify(br));
    console.log("MPLOG rz2 блок " + JSON.stringify(bl) + " помилки " + JSON.stringify(er));
    console.log("MPLOG rz2 приклади " + JSON.stringify(ex));
    return;
  }
  if (MODE === "pics") {
    const t = await rzToken(); const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
    const x = fs.readFileSync(path.join(__dirname, "..", "rozetka.xml"), "utf8"); const pics = {};
    for (const m of x.matchAll(/<offer\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/offer>/g)) pics[m[1]] = [...m[2].matchAll(/<picture>([^<]+)/g)].map((q) => q[1].trim());
    const stuck = []; let pages = 1;
    for (let pg = 1; pg <= pages && pg <= 300; pg++) {
      const r = await get("https://api-seller.rozetka.com.ua/goods/all?page=" + pg, RH);
      const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break;
      for (const p of a) if (p.stock_quantity > 0 && !p.url) stuck.push(p); await sleep(120);
    }
    const res = { live: 0, dead: 0, nopic: 0 }, deadEx = [], byBrandDead = {}, created = {};
    for (const p of stuck) {
      tally(created, String(p.created_at || "?").slice(0, 10));
      const ps = pics[p.price_offer_id] || []; if (!ps.length) { res.nopic++; continue; }
      const h = await fetch(ps[0], { method: "GET", headers: { "User-Agent": "Mozilla/5.0 RozetkaBot" } }).catch(() => null);
      const ok = h && h.status === 200 && /image/.test(h.headers.get("content-type") || "");
      if (ok) res.live++; else { res.dead++; tally(byBrandDead, p.price_producer_name); if (deadEx.length < 10) deadEx.push([p.article, h && h.status, ps[0]]); }
      await sleep(80);
    }
    console.log("MPLOG pics застряглих=" + stuck.length + " перше_фото " + JSON.stringify(res) + " биті_за_брендом " + JSON.stringify(byBrandDead));
    console.log("MPLOG pics дати_створення " + JSON.stringify(created));
    console.log("MPLOG pics биті_приклади " + JSON.stringify(deadEx));
    return;
  }
  if (MODE === "rzphotos") {
    // 21.12.2026: скільки фото Rozetka реально має на картках LETIMO проти фіду (чи не загубилось перше фото спереду)
    const t = await rzToken(); const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
    const x = fs.readFileSync(path.join(__dirname, "..", "rozetka.xml"), "utf8"); const pics = {};
    for (const m of x.matchAll(/<offer\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/offer>/g)) pics[m[1]] = [...m[2].matchAll(/<picture>([^<]+)/g)].map((q) => q[1].trim());
    let pages = 1, shown = 0, n = 0; const miss = [];
    for (let pg = 1; pg <= pages && pg <= 300; pg++) {
      const r = await get("https://api-seller.rozetka.com.ua/goods/all?page=" + pg, RH);
      const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break;
      for (const p of a) {
        if (!/^LETIMO/i.test(String(p.article || "")) && !/LETIMO/.test(String(p.name_ua || ""))) continue;
        n++;
        if (shown < 1) { shown++; console.log("MPLOG rzphotos keys " + Object.keys(p).join(",")); console.log("MPLOG rzphotos sample " + cut(Object.fromEntries(Object.entries(p).filter(([k]) => /photo|image|pic|url|offer|article/i.test(k))), 2500)); }
        const ph = p.photo || p.photos || p.images || p.pictures || [];
        const cnt = Array.isArray(ph) ? ph.length : -1; const feed = (pics[p.price_offer_id] || []).length;
        if (cnt >= 0 && feed && cnt < feed) miss.push([p.article, p.price_offer_id, p.rz_item_id || p.id, cnt, feed]);
      }
      await sleep(120);
    }
    console.log("MPLOG rzphotos LETIMO карток " + n + ", менше фото ніж у фіді: " + miss.length);
    for (const m of miss) console.log("MPLOG rzphotos miss " + JSON.stringify(m));
    return;
  }
  if (MODE === "rzlist") {
    const t = await rzToken(); const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
    let pages = 1; const rows = [];
    for (let pg = 1; pg <= pages && pg <= 300; pg++) {
      const r = await get("https://api-seller.rozetka.com.ua/goods/all?page=" + pg, RH);
      const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break;
      for (const p of a) if (p.stock_quantity > 0 && !p.url) rows.push([p.price_offer_id, p.item_id, p.article, p.upload_status_title, p.price_producer_name, String(p.name_ua).replace(/[|\n]/g, " ").slice(0, 110)].join("|"));
      await sleep(120);
    }
    for (let i = 0; i < rows.length; i += 20) console.log("MPLOG rzlist " + rows.slice(i, i + 20).join("~~"));
    console.log("MPLOG rzlist_n " + rows.length);
    return;
  }
  if (MODE === "hidden") {
    const t = await rzToken(); const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
    let pages = 1, n = 0, inStock = 0; const rs = {}, rsStock = {}, br = {}, ex = [];
    for (let pg = 1; pg <= pages && pg <= 200; pg++) {
      const r = await get("https://api-seller.rozetka.com.ua/goods/hidden?page=" + pg + "&pageSize=100", RH);
      const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount;
      if (pg === 1) { console.log("MPLOG hid HTTP " + r.s + " ckeys " + Object.keys(c).join(",") + " meta " + cut(c._meta || {}, 200)); if (a[0]) console.log("MPLOG hid item " + cut(a[0], 3000)); }
      if (!a.length) break;
      for (const p of a) { n++; const st = (+p.stock_quantity || 0) > 0 || p.available === 1;
        const reasons = [].concat(p.blocked_reason || [], p.hide_reasons || [], p.hidden_reasons || [], p.reasons || [], p.moderation_reasons || []).map((x) => (typeof x === "string" ? x : (x.title || x.name || x.reason || JSON.stringify(x)))).map((s) => String(s).slice(0, 140));
        if (!reasons.length) reasons.push(String(p.error_reason || p.comment || p.hide_reason || "-").slice(0, 140));
        reasons.forEach((x) => { tally(rs, x); if (st) tally(rsStock, x); });
        if (st) { inStock++; tally(br, p.price_producer_name || p.producer_name); if (ex.length < 15) ex.push([p.price_offer_id, p.article, reasons.join(" / ").slice(0, 120), String(p.name_ua || p.name).slice(0, 50)]); } }
      await sleep(150);
    }
    console.log("MPLOG hid n=" + n + " з_залишком=" + inStock);
    console.log("MPLOG hid причини_всі " + cut(rs, 3500));
    console.log("MPLOG hid причини_з_залишком " + cut(rsStock, 3500));
    console.log("MPLOG hid бренди_з_залишком " + JSON.stringify(br));
    console.log("MPLOG hid приклади " + JSON.stringify(ex));
    return;
  }
  if (MODE === "hidparams") { // 24.12.2026: що кабінет Rozetka бачить у прихованих товарах (лише читання)
    const t = await rzToken(); const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" }; const B = "https://api-seller.rozetka.com.ua";
    const r0 = await get(B + "/goods/hidden?page=1&pageSize=3", RH); const a = (r0.j && r0.j.content && r0.j.content.items) || [];
    console.log("HP n " + a.length + " HTTP " + r0.s); if (a[0]) console.log("HP keys " + Object.keys(a[0]).join(","));
    for (const e of ["params", "attributes", "details", "options", "price_params", "item_details"]) { const r = await get(B + "/goods/hidden?page=1&pageSize=1&expand=" + e, RH); const q = r.j && r.j.content && r.j.content.items && r.j.content.items[0]; console.log("HP expand " + e + " HTTP " + r.s + " " + (q ? Object.keys(q).filter((k) => a[0] && !(k in a[0])).join(",") + " " + JSON.stringify(q[e] || null).slice(0, 1200) : JSON.stringify(r.j).slice(0, 200))); await sleep(150); }
    for (const p of a.slice(0, 1)) for (const u of ["/items/" + p.item_id + "?expand=details,params,attributes", "/items/" + p.rz_item_id, "/goods/" + p.item_id, "/goods/view?item_id=" + p.item_id, "/goods/params?item_id=" + p.item_id, "/items/item-details?item_id=" + p.item_id]) {
      const r = await get(B + u, RH); console.log("HP " + r.s + " " + u + " " + JSON.stringify(r.j).slice(0, 1800)); await sleep(150); }
    return;
  }
  if (MODE === "hiddump") {
    const t = await rzToken(); const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
    let pages = 1;
    for (let pg = 1; pg <= pages && pg <= 200; pg++) {
      const r = await get("https://api-seller.rozetka.com.ua/goods/hidden?page=" + pg + "&pageSize=100", RH);
      const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break;
      for (const p of a) console.log("HD " + JSON.stringify({ rz: p.rz_item_id, o: p.price_offer_id, a: p.article, st: p.stock_quantity, b: p.price_producer_name,
        r: (p.blocked_reason || []).map((x) => [x.reason_id, x.title && x.title.slice(0, 60), x.affected_fields, x.comment || x.manager_comment || null]),
        ru: p.name_ru, ua: p.name_ua, ph: (p.photo || []).length, ch: p.change_status, chs: p.changes && p.changes.status, cr: p.changes && p.changes.reasons, cat: p.rz_category && p.rz_category.title_ua }));
      await sleep(150);
    }
    return;
  }
  if (MODE === "rzorders") { // 14.12.2026: замовлення Rozetka з товаром (FIND_NAME), лише читання
    const H = { Authorization: "Bearer " + (await rzToken()), "Content-Language": "uk", Accept: "application/json" }; const FIND_NAME = (process.env.FIND_NAME || "").toLowerCase();
    for (let page = 1; page <= 6; page++) {
      const r = await fetch("https://api-seller.rozetka.com.ua/orders/search?expand=purchases,status_data&sort=-id&page=" + page, { headers: H });
      const j = await r.json().catch(() => ({})); const os = (j.content && j.content.orders) || [];
      for (const o of os) { const ps = o.purchases || []; const hit = ps.find((p) => String((p.item_name || (p.item && p.item.name) || "")).toLowerCase().includes(FIND_NAME));
        if (hit) console.log("MPLOG rzorder " + JSON.stringify({ id: o.id, created: o.created, status: o.status, status_name: o.status_data && o.status_data.name, item: hit.item_name || (hit.item && hit.item.name), qty: hit.quantity })); }
      if (!os.length) break;
    }
    return;
  }
  if (MODE === "changes") {
    const t = await rzToken(); const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
    const hid = new Set(); { let pages = 1; for (let pg = 1; pg <= pages && pg <= 200; pg++) { const r = await get("https://api-seller.rozetka.com.ua/goods/hidden?page=" + pg + "&pageSize=100", RH); const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break; a.forEach((p) => hid.add(String(p.price_offer_id))); await sleep(120); } }
    for (const cs of [0, 1, 2, 3, 4, 5, 6]) {
      let pages = 1, n = 0, inHid = 0; const rs = {}, ex = [];
      for (let pg = 1; pg <= pages && pg <= 80; pg++) {
        const r = await get("https://api-seller.rozetka.com.ua/goods/changes?page=" + pg + "&pageSize=100&change_status=" + cs, RH);
        const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount;
        if (pg === 1 && (cs === 2 || cs === 0)) a.slice(0, 4).forEach((q) => console.log("MPLOG chg" + cs + " " + cut({ o: q.price_offer_id, ru: q.name_ru, ua: q.name_ua, ch: q.changes, up: q.updated_price }, 2500)));
        if (!a.length) break;
        for (const p of a) { n++; if (hid.has(String(p.price_offer_id))) inHid++; const ch = p.changes || {};
          (ch.reasons || []).forEach((x) => tally(rs, String(x.title || x.reason || JSON.stringify(x)).slice(0, 90)));
          if (ex.length < 3) ex.push([p.price_offer_id, JSON.stringify(ch.changed_fields).slice(0, 80), String(p.name_ua).slice(0, 40)]); }
        await sleep(120);
      }
      console.log("MPLOG chg status=" + cs + " n=" + n + " з_них_приховані=" + inHid + " причини " + cut(rs, 1500) + " приклади " + JSON.stringify(ex));
    }
    return;
  }
  if (MODE === "qdates") {
    const t = await rzToken(); const RH = { Authorization: "Bearer " + t, "Content-Language": "uk", Accept: "application/json" };
    for (const cs of [4, 0, 2]) { let pages = 1; const d = {}; for (let pg = 1; pg <= pages && pg <= 80; pg++) { const r = await get("https://api-seller.rozetka.com.ua/goods/changes?page=" + pg + "&pageSize=100&change_status=" + cs, RH); const c = (r.j && r.j.content) || {}; const a = c.items || []; if (c._meta) pages = c._meta.pageCount; if (!a.length) break; a.forEach((p) => tally(d, String((p.changes && p.changes.change_date) || "?").slice(0, 10))); await sleep(120); }
      console.log("MPLOG qd status=" + cs + " " + JSON.stringify(Object.fromEntries(Object.entries(d).sort()))); }
    return;
  }
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
