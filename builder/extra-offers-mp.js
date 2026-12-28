"use strict";
// 28.12.2026 (Дмитро: «Розетка Каста епіцентр і все решту»): жіночі трусики TR5 (набір 5 шт) для rozetka.xml і epicentr.xml.
// Коди фільтрів — з офіційних довідників (Rozetka 2336822 «Жіночі трусики», Епіцентр 8960 «Труси» (7210 «Жіночі труси» закрито: deleted)), зняті 28.12.2026.
// Kasta: картку створено вручну в кабінеті, залишок шле kasta-stock-push.js. У kasta.xml НЕ додаємо (був би дубль).
// Запуск: node builder/extra-offers-mp.js rozetka | epicentr. Ідемпотентно; артикула немає в KeyCRM — офер не додає.
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const D = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "extra-offers.json"), "utf8")).tr5;
const IMG = "https://dklyminc-create.github.io/letimo-feeds/img/women/tr5-";
const PR = Object.assign({ rozetka: D.price, epicentr: D.price }, D.prices || {});
const ROWS = [["S", "62–66", "86–92"], ["M", "66–71", "92–97"], ["L", "71–78", "97–105"], ["XL", "78–82", "105–109"], ["2XL", "82–86", "109–114"]];
const lines = (a, b) => ROWS.map((r) => `<li>${r[0]}: ${a} ${r[1]} см, ${b} ${r[2]} см</li>`).join("");
const UA = `<p>Набір жіночих трусиків із натуральної бавовни, 5 штук. Бавовняні сліпи в рубчик на кожен день: 95 % бавовни, щоб тіло дихало, і 5 % еластану, щоб тканина тягнулася та тримала форму.</p><h3>Чому їх зручно носити</h3><ul><li>Натуральна бавовна 95 %: м’яка до тіла, пропускає повітря.</li><li>Тканина в рубчик добре тягнеться й сідає по фігурі.</li><li>Середня посадка і класичний крій сліп.</li><li>М’яка резинка на талії та окантовка по ніжці.</li><li>Зручно й вагітним: пояс лягає під животиком і не тисне на нього.</li></ul><h3>Що в наборі</h3><p>5 трусиків одного розміру, по одному кожного кольору: чорні, темно-сині, сірі, м’ятні, рожеві. Набір запакований у зіп-пакет.</p><h3>Розмірна сітка</h3><ul>${lines("талія", "стегна")}</ul><p>Міряйте стегна по найширшій точці. Між двома розмірами обирайте більший.</p><h3>Склад і догляд</h3><p>95 % бавовна, 5 % еластан. Прання при 30 °C зі схожими кольорами, без відбілювача.</p>`;
const RU = `<p>Набор женских трусов из натурального хлопка, 5 штук. Хлопковые слипы в рубчик на каждый день: 95 % хлопка, чтобы тело дышало, и 5 % эластана, чтобы ткань тянулась и держала форму.</p><h3>Почему их удобно носить</h3><ul><li>Натуральный хлопок 95 %: мягкий к телу, пропускает воздух.</li><li>Ткань в рубчик хорошо тянется и садится по фигуре.</li><li>Средняя посадка и классический крой слип.</li><li>Мягкая резинка на талии и окантовка по ножке.</li><li>Удобно и беременным: пояс ложится под животиком и не давит на него.</li></ul><h3>Что в наборе</h3><p>5 трусов одного размера, по одним каждого цвета: черные, темно-синие, серые, мятные, розовые. Набор упакован в зип-пакет.</p><h3>Размерная сетка</h3><ul>${lines("талия", "бедра")}</ul><p>Измеряйте бедра по самой широкой точке. Между двумя размерами выбирайте больший.</p><h3>Состав и уход</h3><p>95 % хлопок, 5 % эластан. Стирка при 30 °C с похожими цветами, без отбеливателя.</p>`;
function stock() { const m = {}, f = path.join(ROOT, "_data", "keycrm-stock.yml"); if (!fs.existsSync(f)) return m; for (const o of fs.readFileSync(f, "utf8").matchAll(/<vendorCode>([^<]+)<\/vendorCode><quantity_in_stock>(\d+)/g)) m[o[1]] = +o[2]; return m; }
const sz = (i) => (i.sku === "TR5-XXL" ? "2XL" : i.sku.slice(4));
const pics = (a) => a.map((p) => `<picture>${IMG}${p}.jpg</picture>`).join("\n");
// Rozetka: фото без написів (правила модерації)
const RZ_SIZE = { S: 1003885, M: 1003941, L: 1003976, XL: 1004039, "2XL": 3015783 };
const rz = (i, q) => `<offer id="${i.id}" available="${q > 0}">
<currencyId>UAH</currencyId>
<categoryId>99351</categoryId>
<vendor>Без бренду</vendor>
<article>TR5</article>
<name><![CDATA[Набор женских трусов слипы из хлопка в рубчик TR5 5 шт разноцветный ${sz(i)}]]></name>
<name_ua><![CDATA[Набір жіночих трусів сліпи з бавовни в рубчик TR5 5 шт різнобарвний ${sz(i)}]]></name_ua>
<description_ua><![CDATA[${UA}]]></description_ua>
<description><![CDATA[${RU}]]></description>
<price>${PR.rozetka}</price>
<stock_quantity>${q}</stock_quantity>
${pics(["stack", "grey-front", "grey-back", "black-front", "pink-front", "mint-front", "navy-front", "preg-side"])}
<param name="Колір" paramid="131559" valueid="1008519">Різнобарвний</param>
<param name="Розмір" paramid="131496" valueid="${RZ_SIZE[sz(i)]}">${sz(i)}</param>
<param name="Тип" paramid="144072" valueid="1353272">Сліпи</param>
<param name="Посадка" paramid="60402" valueid="184167">Середня</param>
<param name="Матеріал" paramid="131573" valueid="1011004">Бавовна</param>
<param name="Модель" paramid="141720" valueid="4593306">В рубчик</param>
<param name="Особливості" paramid="136297" valueid="4268500">Набір</param>
<param name="Принт" paramid="249703" valueid="4140128">Однотонний</param>
<param name="Теги" paramid="216134" valueid="4145473">Набір жіночих трусів</param>
<param name="Кількість в упаковці" paramid="92802" valueid="577119">5</param>
<param name="Склад" paramid="131615">95% бавовна, 5% еластан</param>
<param name="Країна-виробник товару" paramid="98900" valueid="544331">Китай</param>
<barcode>${i.ean}</barcode>
</offer>`;
const EP = {
  S: ["a5bdeb4a3d16a6ac2240a6b2fd65c52d", "591f86e855ecd", "S"], M: ["e234302d0c0117c5260f3d3ec7487823", "591f86e855b1a", "M"], L: ["707797a812d27f9ffe5b420a0e32a923", "591f86e85570d", "L"],
  XL: ["64105efc9d26cbf30ff3c9aaef88ea61", "591f86e856379", "XL"], "2XL": ["08cbbcff3108715bb98b2857fdc790d4", "9ab946550af494a1ca0d960b42a43081", "2XL"],
};
const xe = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const pe = (n, c, v, t) => `<param name="${n}" paramcode="${c}"${v ? ` valuecode="${v}"` : ""}>${t}</param>`;
const ep = (i, q) => { const s = sz(i), e = EP[s]; return `<offer id="${i.id}" available="${q > 0}">
<price>${PR.epicentr}</price>
<category code="8960">Труси</category>
<attribute_set code="8960">Труси</attribute_set>
<name lang="ua">Набір жіночих трусів сліпи з натуральної бавовни в рубчик, 5 шт, розмір ${s}</name>
<name lang="ru">Набор женских трусов слипы из натурального хлопка в рубчик, 5 шт, размер ${s}</name>
${pics(["stack", "grey-front", "grey-back", "size2", "comfort", "preg", "black-front", "pink-front", "mint-front", "navy-front"])}
<description lang="ua">${xe(UA)}</description>
<description lang="ru"><![CDATA[${RU}]]></description>
<param paramcode="producer_code" name="Модель виробника (референцiя)"><![CDATA[TR5]]></param>
<vendor code="755b97b05db04c338a1d7eeaaca523ad">No name</vendor>
<country_of_origin code="chn">Китай</country_of_origin>
${[pe("Міра виміру", "measure", "measure_pcs", "шт."), pe("Мінімальна кратність товару", "ratio", "", "1"), pe("Висота", "height", "", "40"), pe("Глибина", "length", "", "250"), pe("Ширина", "width", "", "200"), pe("Вага", "weight", "", "250"),
    pe("Вид", "9673", "d6e09100919cd4693cee5f870a52ced4,9d7e603d054cb6e495155a6f58ae83fd", "сліпи,набір"), pe("Стать", "2469", "591f86e853d83", "жіночі"),
    pe("Розмір", "5575", e[0], s), pe("Розмір (міжнародний)", "8076", e[1], e[2]),
    pe("Базовий колір", "12097", "5e9692ab552d40c07b097adea08524ac", "різнокольоровий"), pe("Колір виробника", "78", "hbrprb2v", "різнокольоровий"),
    pe("Матеріал", "52", "59474de511c70,59474de5130ad", "бавовна,еластан"), `<param lang="ua" paramcode="5123" name="Склад тканини">95% бавовна, 5% еластан</param>`,
    pe("Візерунок", "2075", "7b1efea9db4ebf0af8e4e6031d2116ca", "без візерунка (однотонний)"), pe("Дизайн", "4826", "6ede9ff8c2ed7abee1b4daf6b4f21e73", "однотонний"),
    pe("Призначення", "9672", "ac3fc3475953e0916e91b242e41abe3e", "повсякденний"), pe("Особливості", "4411", "0338b23fb6253c92f4d042a79f93f51c", "комфортна посадка"),
    pe("Сезон", "11252", "032a76f006958eeeb24fec6826029f99,ff673d4b42cdfca74196a1b2022a8493,0fc7634024565ea1ef37a8bb952c83a9,72cfa1c447bdd8a88091400a7d9a2c41", "літо,зима,осінь,весна"),
    pe("Популярні запити", "7165", "25e72da2c13150f6a65dbf1ce4ecfe52", "для вагітних"), pe("Обмін та повернення", "14195", "2252d7a7d020a80f0a9db58a4db477b5", "поверненню не підлягає"),
    pe("Штрих-код", "barcodes", "", i.ean)].join("\n")}
</offer>`; };
function add(f, mk, cat) {
  const p = path.join(ROOT, f); if (!fs.existsSync(p)) return;
  const s = stock(), its = D.items.filter((i) => s[i.sku] !== undefined);
  let x = fs.readFileSync(p, "utf8").replace(/<offer id="99000\d+"[\s\S]*?<\/offer>\s*/g, "").replace(/\s*<category id="99351"[^>]*>[^<]*<\/category>/g, "");
  if (its.length) {
    if (cat) x = x.replace(/\s*<\/categories>/, "\n" + cat + "\n</categories>");
    const k = x.lastIndexOf("</offers>"); x = x.slice(0, k) + its.map((i) => mk(i, s[i.sku])).join("\n") + "\n" + x.slice(k);
  }
  fs.writeFileSync(p, x); console.log("EXTRA-MP: " + f + " — " + its.length + " оферів: " + its.map((i) => i.sku + "=" + s[i.sku]).join(", "));
}
if (require.main === module) {
  if (process.argv.includes("rozetka")) add("rozetka.xml", rz, '<category id="99351" rz_id="2336822">Жіночі трусики</category>');
  if (process.argv.includes("epicentr")) add("epicentr.xml", ep);
}
module.exports = { stock, items: D.items };
