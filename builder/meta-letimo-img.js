"use strict";
// 13.12.2026 (Дмитро: «дай мені фід на інстаграм каталог»): окремий каталог Meta для власного бренду LETIMO (meta-letimo.xml).
// Фід збирає meta-own-stock.js (META_BRANDS=LETIMO, лише наявність із KeyCRM); тут головне фото замінюється на студійний кадр
// каталогу з _data/meta-letimo-img.json, а фото з сайту лишаються додатковими (Meta: до 20 додаткових).
const fs = require("fs");
const F = process.env.META_OUT || "meta-letimo.xml";
const M = JSON.parse(fs.readFileSync("_data/meta-letimo-img.json", "utf8")).img;
let x = fs.readFileSync(F, "utf8"), n = 0, items = 0;
x = x.replace(/<item>[\s\S]*?<\/item>/g, (it) => {
  items++;
  const id = (it.match(/<g:id>([^<]+)<\/g:id>/) || [])[1]; const img = id && M[id.trim()];
  if (!img) return it;
  const old = (it.match(/<g:image_link>([^<]*)<\/g:image_link>/) || [])[1];
  it = it.replace(/<g:image_link>[^<]*<\/g:image_link>/, "<g:image_link>" + img + "</g:image_link>" + (old ? "\n\t\t\t<g:additional_image_link>" + old + "</g:additional_image_link>" : ""));
  let k = 0; it = it.replace(/\s*<g:additional_image_link>[^<]*<\/g:additional_image_link>/g, (a) => (++k <= 20 ? a : ""));
  n++; return it;
});
fs.writeFileSync(F, x);
console.log("meta-letimo: товарів " + items + ", студійне фото поставлено " + n);
if (items && !n) process.exit(1);
