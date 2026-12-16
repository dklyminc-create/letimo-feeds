"use strict";
// Разове довантаження фото на Prom для конкретних оферів (16.12.2026).
// STEP=build: з prom.xml.gz бере лише офери IDS, додає до адрес фото «?r=<час>» (щоб Prom завантажив їх заново) → prom-photofix.xml.
// STEP=import: чекає, поки GitHub Pages віддасть файл, діагностує by_external_id, запускає POST /products/import_url
//   лише для фото (updated_fields: images_urls, only_update, mark_missing_product_as: none — інші товари не чіпає) і чекає статусу.
const fs = require("fs");
const zlib = require("zlib");
const TOKEN = String(process.env.PROM_API_TOKEN || "").trim();
const API = "https://my.prom.ua/api/v1";
const IDS = String(process.env.IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
const URL_MINI = "https://dklyminc-create.github.io/letimo-feeds/prom-photofix.xml";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const H = { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json", Accept: "application/json" };
async function api(method, url, body) {
  const r = await fetch(API + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  return { status: r.status, j, t: t.slice(0, 400) };
}
(async () => {
  if (process.env.STEP === "download") {
    // завантажити фото оферів у _photofix/<sku>/N.jpg (для ручного довантаження в кабінеті Prom)
    const x = zlib.gunzipSync(fs.readFileSync("prom.xml.gz")).toString("utf8");
    const re = /<offer id="([^"]+)"[^>]*>([\s\S]*?)<\/offer>/g; let m; const rep = [];
    while ((m = re.exec(x))) {
      if (!IDS.includes(m[1])) continue;
      const sku = (m[2].match(/<vendorCode>([^<]+)/) || [])[1] || m[1];
      const pics = [...m[2].matchAll(/<picture>([^<]+)<\/picture>/g)].map((z) => z[1]);
      fs.mkdirSync("_photofix/" + sku, { recursive: true });
      let n = 0;
      for (const u of pics) {
        try { const r = await fetch(u); if (r.ok) { n++; fs.writeFileSync("_photofix/" + sku + "/" + n + ".jpg", Buffer.from(await r.arrayBuffer())); } } catch (e) {}
      }
      rep.push(sku + " " + n + "/" + pics.length);
    }
    console.log(rep.join("\n"));
    return;
  }
  if (process.env.STEP === "build") {
    const x = zlib.gunzipSync(fs.readFileSync("prom.xml.gz")).toString("utf8");
    const head = x.slice(0, x.indexOf("<offers>") + "<offers>".length);
    const tail = x.slice(x.lastIndexOf("</offers>"));
    const ts = Date.now();
    const offs = [];
    const re = /<offer id="([^"]+)"[^>]*>[\s\S]*?<\/offer>/g; let m;
    while ((m = re.exec(x))) if (IDS.includes(m[1])) offs.push(m[0].replace(/<picture>([^<]+)<\/picture>/g, (a, u) => "<picture>" + u + (u.includes("?") ? "&" : "?") + "r=" + ts + "</picture>"));
    fs.writeFileSync("prom-photofix.xml", head + "\n" + offs.join("\n") + "\n" + tail);
    console.log("prom-photofix.xml: оферів " + offs.length + " з " + IDS.length);
    return;
  }
  const out = { at: new Date().toISOString(), ids: IDS, diag: [], import: null, status: [] };
  for (const id of IDS) {
    const r = await api("GET", "/products/by_external_id/" + encodeURIComponent(id));
    const p = (r.j && r.j.product) || {};
    out.diag.push({ id, http: r.status, prom_id: p.id, sku: p.sku, main_image: p.main_image ? String(p.main_image).slice(-60) : null, images: Array.isArray(p.images) ? p.images.length : null, external_id: p.external_id });
    await sleep(300);
  }
  // чекаємо Pages
  let ok = false;
  for (let a = 0; a < 30 && !ok; a++) {
    try { const r = await fetch(URL_MINI + "?nc=" + Date.now()); const t = r.ok ? await r.text() : ""; ok = IDS.every((id) => t.includes('<offer id="' + id + '"')); } catch (e) {}
    if (!ok) await sleep(15000);
  }
  out.pages_ready = ok;
  if (ok) {
    const body = { url: URL_MINI, force_update: true, only_available: false, only_update: true, mark_missing_product_as: "none", updated_fields: ["images_urls"] };
    const r = await api("POST", "/products/import_url", body);
    out.import = { http: r.status, body: r.j || r.t };
    const iid = r.j && r.j.id;
    for (let a = 0; iid && a < 40; a++) {
      await sleep(20000);
      const s = await api("GET", "/products/import/status/" + iid);
      out.status.unshift(s.j || s.t);
      if (s.j && /SUCCESS|PARTIAL|FATAL/.test(String(s.j.status))) break;
    }
  }
  fs.mkdirSync("_diag", { recursive: true });
  fs.writeFileSync("_diag/prom-photo-fix.json", JSON.stringify(out, null, 1));
  console.log(JSON.stringify({ pages_ready: out.pages_ready, import: out.import, last: out.status[0] }).slice(0, 800));
})();
