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
