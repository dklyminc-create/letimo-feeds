"use strict";
// 09.12.2026: Епіцентр тримає частину карток в інших наборах, ніж обирає фід (напр. комбінезони MagBaby — «Дитячі зимові комбінезони» 796,
// а не «Комбінезони дитячі» 9092; шапки Honey/Abel — «Головні убори для новонароджених» 166; сукні з лосинами Mila — «Костюми дитячі» 2427).
// Через це повний імпорт «Оновити все» лишав їх у статусі «Наповнення контентом». Тут після збирання фіду для таких артикулів
// підставляємо набір картки та її характеристики з _data/epi-card-overrides.json (ціна, наявність, назви, фото — з фіду, як і були).
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const OV = path.join(ROOT, "_data", "epi-card-overrides.json");
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
for (const f of ["epicentr.xml", "_test/epicentr.xml"]) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p) || !fs.existsSync(OV)) continue;
  const ov = JSON.parse(fs.readFileSync(OV, "utf8"));
  let x = fs.readFileSync(p, "utf8"), n = 0;
  x = x.replace(/<offer id="([^"]+)"([^>]*)>([\s\S]*?)<\/offer>/g, (all, id, attrs, body) => {
    const o = ov[id]; if (!o) return all;
    n++;
    body = body
      .replace(/<category code="\d+">[^<]*<\/category>/, `<category code="${o.S}">${o.T}</category>`)
      .replace(/<attribute_set code="\d+">[^<]*<\/attribute_set>/, `<attribute_set code="${o.S}">${o.T}</attribute_set>`)
      .replace(/<param\b[^>]*>[\s\S]*?<\/param>\n?/g, "");
    return `<offer id="${id}"${attrs}>${body.replace(/\n*$/, "\n")}${o.p.join("\n")}\n</offer>`;
  });
  fs.writeFileSync(p, x);
  console.log(`Епіцентр: набір картки підставлено для ${n} товарів у ${f}`);
}

// 19.12.2026 (Дмитро): ціни Епіцентру на комбінезони ДоРечі власного складу — як на Prom (Аполло за РРЦ, Діскавері 2600)
const EPI_PRICE = { "DR-2076-74": 2295, "DR-2076-80": 2295, "DR-2076-86": 2295, "DR-2076-92": 2295, "DR-2119-80": 2750, "DR-2118-80": 2750, "DR-2118-86": 2750, "DR-2083": 2600, "DR-2084": 2600, "DR-2085": 2600, "DR-2086": 2600 };
for (const f of ["epicentr.xml", "_test/epicentr.xml"]) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  let n = 0;
  const x = fs.readFileSync(p, "utf8").replace(/<offer id="([^"]+)"([^>]*)>([\s\S]*?)<\/offer>/g, (all, id, attrs, body) => {
    const pr = EPI_PRICE[id]; if (!pr) return all;
    n++;
    return `<offer id="${id}"${attrs}>` + body.replace(/<price>[^<]*<\/price>/, `<price>${pr}</price>`).replace(/<price_old>[^<]*<\/price_old>\s*/, "") + "</offer>";
  });
  fs.writeFileSync(p, x);
  console.log(`Епіцентр: ціну ДоРечі власного складу виставлено для ${n} товарів у ${f}`);
}

// 19.12.2026 (Дмитро): «Дитячий/Дитяча…» у назвах на Епіцентрі (пошукова видача); вушанка — без, вона доросла.
for (const f of ["epicentr.xml", "_test/epicentr.xml"]) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  const st = { n: 0, ex: [] };
  fs.writeFileSync(p, require("./prom-titles").fixEpi(fs.readFileSync(p, "utf8"), st));
  console.log(`Епіцентр: назви уточнено (Дитячий/…) — ${st.n} у ${f}`);
}
