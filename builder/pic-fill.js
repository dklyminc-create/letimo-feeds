"use strict";
// 14.12.2026 (Дмитро: «Тренд на флісі чорний повинен бути активний на Розетці»).
// Розетка не продає товар, у якого в прайсі немає жодного <picture> — ставить залишок 0, хоча ми передаємо «в наявності».
// Частині товарів ДоРечі збирач не підтягує фото (їх немає у фіді постачальника), хоча на сайті фото є.
// Тут: для офферів «в наявності» БЕЗ жодного фото беремо фото з Google-фіду сайту за артикулом (vendorCode з prom.xml)
// і дописуємо їх у rozetka.xml і prom.xml.gz. Офери з фото не чіпаємо. Нічого не прибираємо. DRY_RUN=1 — лише звіт.
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const ROOT = path.join(__dirname, "..");
const GFEED = "https://letimo.com.ua/marketplace-integration/google-feed/b573742161465e3a2deba881f9129298?langId=3";
const DRY = process.env.DRY_RUN === "1";
const MAXP = 8;

(async () => {
  const promGz = path.join(ROOT, "prom.xml.gz"), rzF = path.join(ROOT, "rozetka.xml");
  const EPI_ONLY = process.env.EPI_ONLY === "1"; // 16.12.2026: окремий запуск у workflow Епіцентру — лише epicentr.xml
  if (!fs.existsSync(promGz) || (!EPI_ONLY && !fs.existsSync(rzF))) { console.log("PIC-FILL пропуск: немає фідів"); return; }
  let g = "";
  try { const r = await fetch(GFEED, { headers: { "User-Agent": "Mozilla/5.0 LETIMO-feeds" } }); g = await r.text(); } catch (e) { console.log("PIC-FILL: не вдалося взяти фід сайту — " + e); g = ""; }
  const siteOk = g.length >= 1e6 && g.indexOf("<g:id>") >= 0;
  if (!siteOk) console.log("PIC-FILL: фід сайту недоступний/не схожий на справжній (" + g.length + " б) — лише фото з _data/dr-pics.json");
  const pics = {};
  for (const m of g.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const it = m[1]; const id = ((it.match(/<g:id>([^<]*)<\/g:id>/) || [])[1] || "").trim(); if (!id) continue;
    const u = [...it.matchAll(/<g:(?:image_link|additional_image_link)>([^<]+)<\/g:(?:image_link|additional_image_link)>/g)].map((z) => z[1].trim()).filter(Boolean);
    if (u.length) pics[id] = u.slice(0, MAXP);
  }
  // 15.12.2026 (Дмитро: «так» — фото з сайту ДоРечі): товари в наявності, яких немає ні у фіді постачальника, ні на letimo.com.ua.
  try { const X = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "dr-pics.json"), "utf8")); for (const [vc, arr] of Object.entries(X.p || {})) if (!pics[vc] && arr.length) pics[vc] = arr.map((x) => X.base + x).slice(0, MAXP); } catch (e) { console.log("PIC-FILL: dr-pics.json — " + e); }
  let prom = zlib.gunzipSync(fs.readFileSync(promGz)).toString("utf8");
  const vcById = {};
  for (const m of prom.matchAll(/<offer\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/offer>/g)) {
    const vc = ((m[2].match(/<vendorCode>(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?<\/vendorCode>/) || [])[1] || "").trim(); if (vc) vcById[m[1]] = vc;
  }
  const fill = (xml, label) => { let n = 0; const ex = [];
    const out = xml.replace(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g, (w, a, b) => {
      // 15.12.2026 (Дмитро: «фото візьми з сайту»): Prom позначає «Без фото» і товари не в наявності — дописуємо фото всім офферам без фото.
      if (/<picture>/.test(b)) return w;
      const id = (a.match(/\bid="([^"]+)"/) || [])[1]; const vc = vcById[id] || ((b.match(/<vendorCode>(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?<\/vendorCode>/) || [])[1] || "").trim();
      const u = pics[vc] || (label === "epicentr" ? pics[id] : null); if (!u) return w;
      n++; if (ex.length < 5) ex.push(id + "←" + vc);
      const P = u.map((x) => "<picture>" + x.replace(/&/g, "&amp;") + "</picture>").join("\n");
      if (label === "epicentr" && /<description\b/.test(b)) return `<offer${a}>${b.replace(/<description\b/, P + "\n<description")}</offer>`;
      return `<offer${a}>${b.replace(/\s*$/, "\n" + P + "\n")}</offer>`;
    });
    console.log("PIC-FILL " + label + ": додано фото " + n + " офферам " + JSON.stringify(ex)); return out; };
  // 16.12.2026 (аудит 20 карток): у epicentr.xml усі 145 офферів ДоРечі без жодного фото (на Prom/Rozetka/Kasta — 8 фото з сайту).
  if (EPI_ONLY) {
    const epF = path.join(ROOT, "epicentr.xml");
    if (!fs.existsSync(epF)) { console.log("PIC-FILL: немає epicentr.xml"); return; }
    const ep = fill(fs.readFileSync(epF, "utf8"), "epicentr");
    if (!DRY) fs.writeFileSync(epF, ep);
    return;
  }
  const rz = fill(fs.readFileSync(rzF, "utf8"), "rozetka");
  prom = fill(prom, "prom");
  // 15.12.2026: Kasta відхиляла 152 оффери «Не вказано картинок в оффері, нема тегу <picture>» (ДоРечі тощо) — те саме доповнення і для kasta.xml
  const kaF = path.join(ROOT, "kasta.xml");
  const ka = fs.existsSync(kaF) ? fill(fs.readFileSync(kaF, "utf8"), "kasta") : null;
  if (!DRY) { fs.writeFileSync(rzF, rz); fs.writeFileSync(promGz, zlib.gzipSync(Buffer.from(prom, "utf8"), { level: 9 })); if (ka) fs.writeFileSync(kaF, ka); }
})();
