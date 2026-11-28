"use strict";
// 28.11.2026 (Дмитро): заміна опису (раніше — фото) Clibee HA828-3 Pink (усі розміри 23–28) на сайті. → _diag/hs-ha828-photos.json
const fs = require("fs"), path = require("path");
const API = "https://letimo.com.ua/api/";
const LOGIN = String(process.env.HS_LOGIN || "").trim(), PASS = String(process.env.HS_PASSWORD || "");
const IMG = "https://dklyminc-create.github.io/letimo-feeds/img/clibee/ha828-3-pink-";
const LINKS = [1, 2, 3].map((i) => IMG + String(i).padStart(2, "0") + ".jpg");
const DESC = {"ua": "<p><strong>Дитячі зимові черевики Clibee HA828-3 Pink</strong></p><p>Ніжно-рожеві зимові черевики з пухнастою хутряною опушкою — тепло і по-дівчачому стильно.</p><ul><li>Шнурки + липучка — фіксують ногу й регулюють посадку</li><li>Блискавка збоку — швидко взувати навіть малюкові</li><li>Висока рифлена підошва — тримає на снігу й ковзанці</li><li>Підкладка зі штучного хутра</li></ul><p><strong>Бренд:</strong> Clibee · <strong>колір:</strong> рожевий · <strong>сезон:</strong> зима · <strong>верх:</strong> штучна шкіра · <strong>підкладка:</strong> штучне хутро · <strong>країна:</strong> Китай.</p><p>Перед замовленням виміряйте стопу й звірте з таблицею розмірів.</p>", "ru": "<p><strong>Детские зимние ботинки Clibee HA828-3 Pink</strong></p><p>Нежно-розовые зимние ботинки с пушистой меховой опушкой — тепло и по-девичьи стильно.</p><ul><li>Шнурки + липучка — фиксируют ногу и регулируют посадку</li><li>Молния сбоку — легко обувать даже малышу</li><li>Высокая рифлёная подошва — держит на снегу и гололёде</li><li>Подкладка из искусственного меха</li></ul><p><strong>Бренд:</strong> Clibee · <strong>цвет:</strong> розовый · <strong>сезон:</strong> зима · <strong>верх:</strong> искусственная кожа · <strong>подкладка:</strong> искусственный мех · <strong>страна:</strong> Китай.</p><p>Перед заказом измерьте стопу и сверьте с таблицей размеров.</p>"};
const ARTS = [23, 24, 25, 26, 27, 28].map((s) => "HA828-3-PINK-" + s);
async function call(fn, body) {
  const r = await fetch(API + fn + "/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { raw: t.slice(0, 300), http: r.status }; }
}
const sum = (j) => (j.response && j.response.products || []).map((p) => ({ article: p.article, images: (p.images||[]).length, desc: JSON.stringify(p.description||"").slice(0, 160), video: /<video/.test(JSON.stringify(p.description||"")) }));
(async () => {
  const log = { at: new Date().toISOString() };
  const a = await call("auth", { login: LOGIN, password: PASS });
  if (a.status !== "OK") throw new Error("auth " + a.status);
  const token = a.response.token;
  const before = await call("catalog/export", { token, expr: { article: ARTS } });
  log.before = sum(before);
  if (log.before.length !== ARTS.length) { log.stop = "знайдено " + log.before.length + " з " + ARTS.length; }
  else {
    log.import = await call("catalog/import", { token, products: ARTS.map((article) => ({ article, description: DESC })) });
    await new Promise((r) => setTimeout(r, 10000));
    log.after = sum(await call("catalog/export", { token, expr: { article: ARTS } }));
  }
  fs.writeFileSync(path.join(__dirname, "..", "_diag", "hs-ha828-photos.json"), JSON.stringify(log, null, 1));
  console.log(JSON.stringify(log).slice(0, 1500));
})().catch((e) => { console.log("помилка: " + e.message); process.exitCode = 1; });
