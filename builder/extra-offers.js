"use strict";
// 27.12.2026 (Дмитро «так»): товари лише для маркетплейсів, яких немає на сайті (жіночі трусики, набір 5 шт).
// Запускається ПІСЛЯ збірки й дитячих правил (вік, зріст, «Пакунок малюка» сюди не потрапляють).
// Залишок бере з _data/keycrm-stock.yml; артикула немає в KeyCRM — офер не додає. Ідемпотентно.
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const ROOT = path.join(__dirname, ".."), GZ = path.join(ROOT, "prom.xml.gz"), XML = path.join(ROOT, "prom.xml"), YML = path.join(ROOT, "_data", "keycrm-stock.yml");
const D = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "extra-offers.json"), "utf8")).tr5;
const IMG = "https://dklyminc-create.github.io/letimo-feeds/img/women/tr5-";
const PICS = ["main", "size2", "stack", "comfort", "grey-front", "grey-back", "black-front", "pink-front", "mint-front", "navy-front"];
const ROWS = [["S", "62–66", "86–92"], ["M", "66–71", "92–97"], ["L", "71–78", "97–105"], ["XL", "78–82", "105–109"], ["XXL (2XL)", "82–86", "109–114"]]; // 28.12.2026 (Дмитро): талія + стегна, без ваги
const table = (a, b, c) => `<table><thead><tr><th>${a}</th><th>${b}</th><th>${c}</th></tr></thead><tbody>${ROWS.map((r) => "<tr>" + r.map((x) => `<td>${x}</td>`).join("") + "</tr>").join("")}</tbody></table>`;
const UA = `<p><strong>Набір жіночих трусиків із натуральної бавовни, 5 штук.</strong> Бавовняні сліпи в рубчик на кожен день: 95 % бавовни, щоб тіло дихало, і 5 % еластану, щоб тканина тягнулася та тримала форму.</p>
<h3>Чому їх зручно носити</h3><ul><li><strong>Натуральна бавовна 95 %:</strong> м’яка до тіла, пропускає повітря.</li><li><strong>Тканина в рубчик</strong> добре тягнеться й сідає по фігурі.</li><li><strong>Середня посадка</strong> і класичний крій сліп.</li><li><strong>М’яка резинка</strong> на талії та окантовка по ніжці.</li><li><strong>5 базових кольорів:</strong> чорний, темно-синій, сірий, м’ятний, рожевий.</li></ul>
<h3>Що в наборі</h3><p>5 трусиків одного розміру, по одному кожного кольору. Набір запакований у зіп-пакет.</p>
<h3>Таблиця розмірів</h3>${table("Розмір", "Обхват талії, см", "Обхват стегон, см")}<p>Міряйте стегна по найширшій точці. Якщо ви між двома розмірами, обирайте більший.</p>
<h3>Склад і догляд</h3><p>95 % бавовна, 5 % еластан. Прання при 30 °C зі схожими кольорами, без відбілювача.</p>
<h3>Часті запитання</h3><p><strong>Чи можна обрати кольори?</strong><br>Набір готовий: усі 5 кольорів уже всередині.</p><p><strong>Чи підійдуть бавовняні трусики на літо?</strong><br>Так, бавовна пропускає повітря, тож у них зручно цілий рік.</p><p><strong>Чи можна повернути білизну?</strong><br>Натільна білизна належної якості за законом не підлягає обміну та поверненню, тому звірте розмір із таблицею. Якщо сумніваєтеся, напишіть нам обхват талії та стегон, і ми підкажемо.</p>`;
const RU = `<p><strong>Набор женских трусов из натурального хлопка, 5 штук.</strong> Хлопковые слипы в рубчик на каждый день: 95 % хлопка, чтобы тело дышало, и 5 % эластана, чтобы ткань тянулась и держала форму.</p>
<h3>Почему их удобно носить</h3><ul><li><strong>Натуральный хлопок 95 %:</strong> мягкий к телу, пропускает воздух.</li><li><strong>Ткань в рубчик</strong> хорошо тянется и садится по фигуре.</li><li><strong>Средняя посадка</strong> и классический крой слип.</li><li><strong>Мягкая резинка</strong> на талии и окантовка по ножке.</li><li><strong>5 базовых цветов:</strong> черный, темно-синий, серый, мятный, розовый.</li></ul>
<h3>Что в наборе</h3><p>5 трусов одного размера, по одним каждого цвета. Набор упакован в зип-пакет.</p>
<h3>Таблица размеров</h3>${table("Размер", "Обхват талии, см", "Обхват бедер, см")}<p>Измеряйте бедра по самой широкой точке. Если вы между двумя размерами, выбирайте больший.</p>
<h3>Состав и уход</h3><p>95 % хлопок, 5 % эластан. Стирка при 30 °C с похожими цветами, без отбеливателя.</p>
<h3>Частые вопросы</h3><p><strong>Можно ли выбрать цвета?</strong><br>Набор готовый: все 5 цветов уже внутри.</p><p><strong>Подойдут ли хлопковые трусы на лето?</strong><br>Да, хлопок пропускает воздух, поэтому в них удобно круглый год.</p><p><strong>Можно ли вернуть белье?</strong><br>Нательное белье надлежащего качества по закону не подлежит обмену и возврату, поэтому сверьте размер с таблицей. Если сомневаетесь, напишите нам обхват талии и бедер, и мы подскажем.</p>`;
const KW = "жіночі трусики бавовна, трусики жіночі бавовняні, набір жіночих трусиків, трусики з натуральної бавовни, жіночі труси бавовняні, набір трусів 5 шт, трусики сліпи, трусики в рубчик, жіночі труси набір, бавовняна білизна, труси жіночі 5 штук, сліпи бавовняні, трусики середня посадка, трусики на кожен день, натуральна білизна";
const KR = "женские трусы хлопок, трусы женские хлопковые, набор женских трусов, трусы из натурального хлопка, трусики женские хлопок, набор трусов 5 шт, трусы слипы, трусы в рубчик, комплект женских трусов, хлопковое белье, трусы женские 5 штук, слипы хлопковые, трусы средняя посадка, трусы на каждый день, натуральное белье";
const P = (n, v) => `<param name="${n}">${v}</param>`;
function stock() { const m = {}; if (!fs.existsSync(YML)) return m; for (const o of fs.readFileSync(YML, "utf8").matchAll(/<vendorCode>([^<]+)<\/vendorCode><quantity_in_stock>(\d+)/g)) m[o[1]] = +o[2]; return m; }
function offer(it, q) {
  const on = q > 0;
  return `<offer id="${it.id}" group_id="${D.group}" available="${on}" in_stock="${on}">
    <price>${D.price}</price>
    <currencyId>UAH</currencyId>
    <categoryId>99351</categoryId>
    ${PICS.map((p) => `<picture>${IMG}${p}.jpg</picture>`).join("\n    ")}
    <vendorCode>${it.sku}</vendorCode>
    <vendor>Без бренда</vendor>
    <country>Китай</country>
    <barcode>${it.ean}</barcode>
    <name><![CDATA[Женские трусы из натурального хлопка, набор 5 шт, слипы в рубчик, хлопок 95%, размер ${it.size}]]></name>
    <description><![CDATA[${RU}]]></description>
    <name_ua><![CDATA[Жіночі трусики з натуральної бавовни, набір 5 шт, сліпи в рубчик, бавовна 95%, розмір ${it.size}]]></name_ua>
    <description_ua><![CDATA[${UA}]]></description_ua>
${[P("Міжнародний розмір", it.prom), P("Тип трусів", "Сліп"), P("Посадка", "Середня посадка"), P("Колір", "Різні кольори"), P("Тип тканини", "Бавовна"), P("Візерунки і принти", "Рубчик"), P("Склад", "95% бавовна, 5% еластан"), P("Кількість в упаковці", "5 шт."), P("Стан", "Новий"), P("Країна виробник", "Китай"), P("Призначення", "Повсякденні")].join("\n")}
<quantity_in_stock>${q}</quantity_in_stock>
<keywords>${KR}</keywords>
<keywords_ua>${KW}</keywords_ua>
<portal_category_id>351</portal_category_id>
</offer>`;
}
function add(x) {
  const s = stock(), its = D.items.filter((i) => s[i.sku] !== undefined);
  x = x.replace(/<offer id="99000\d+"[\s\S]*?<\/offer>\s*/g, "").replace(/\s*<category id="99351">[^<]*<\/category>/g, "");
  if (!its.length) { console.log("EXTRA: артикулів TR5 немає в залишках KeyCRM — не додаю"); return x; }
  console.log("EXTRA: додано " + its.length + " оферів: " + its.map((i) => i.sku + "=" + s[i.sku]).join(", "));
  x = x.replace(/\s*<\/categories>/, '\n   <category id="99351">Жіноча білизна</category>\n</categories>');
  const k = x.lastIndexOf("</offers>");
  return x.slice(0, k) + its.map((i) => offer(i, s[i.sku])).join("\n") + "\n" + x.slice(k);
}
if (require.main === module) {
  if (fs.existsSync(GZ)) fs.writeFileSync(GZ, zlib.gzipSync(Buffer.from(add(zlib.gunzipSync(fs.readFileSync(GZ)).toString("utf8")), "utf8"), { level: 9 }));
  if (process.env.EXTRA_XML === "1" && fs.existsSync(XML)) fs.writeFileSync(XML, add(fs.readFileSync(XML, "utf8")));
}
module.exports = { add };
