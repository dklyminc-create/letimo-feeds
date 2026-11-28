"use strict";
// 28.11.2026 (Дмитро): заміна фото Clibee HA828-3 Pink (усі розміри 23–28) на сайті. → _diag/hs-ha828-photos.json
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const IMG = "https://dklyminc-create.github.io/letimo-feeds/img/clibee/ha828-3-pink-";
const LINKS = [1, 2, 3].map((i) => IMG + String(i).padStart(2, "0") + ".jpg");
const ARTS = [23, 24, 25, 26, 27, 28].map((s) => "HA828-3-PINK-" + s);
async function call(fn, body) {
  const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 300), http: r.status }; }
}
const sum = (j) => (j.response && j.response.products || []).map((p) => ({ article: p.article, images: p.images }));
(async () => {
  const log = { at: new Date().toISOString() };
  const a = await call("auth", { login: LOGIN, password: PASS });
  if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token;
  const before = await call("catalog/export", { token, expr: { article: ARTS } });
  log.before = sum(before);
  if (log.before.length !== ARTS.length) { log.stop = "знайдено " + log.before.length + " з " + ARTS.length; }
  else {
    log.import = await call("catalog/import", { token, products: ARTS.map((article) => ({ article, images: { links: LINKS, override: true } })) });
    await new Promise((r) => setTimeout(r, 10000));
    log.after = sum(await call("catalog/export", { token, expr: { article: ARTS } }));
  }
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "hs-ha828-photos.json"), JSON.stringify(log, null, 1));
  console.log(JSON.stringify(log).slice(0, 1500));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
