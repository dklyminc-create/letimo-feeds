"use strict";
// 27.12.2026 (Дмитро: «так»): Horoshop у своєму експорті замінює тире на пробіл — «Розміри: 86 92 (1 2 роки)», «при 30 40  C», «на межі   беріть більший».
// Повертаємо тире й «°» в описах фідів. Міняється лише текст між тегами всередині <description…>; числа, що не є діапазоном, не чіпаємо.
// Rozetka поки ВИМКНЕНА: зміна описів ставить картки в чергу «На підтвердження», а заявка №4951084 ще на модерації. Увімкнути — прибрати з SKIP.
const SKIP = /rozetka/i;
const UNIT = "(?:см|cm|мм|міс|мес|рок|рік|год|лет|тиж|нед|кг|пар|раз|секунд|сек|хв|мин|ростом|на(?![а-яіїєґ])|і(?![а-яіїєґ])|и(?![а-яіїєґ])|°|[CС](?![A-Za-zА-Яа-яІіЇїЄєҐґ]))";
const RANGE = new RegExp("(^|[^\\d.,–\\-/])(\\d{1,3}) (\\d{1,3})(?=\\s*(?:" + UNIT + "|[(),.;]|—|/(?!\\d)|$))(?!\\s*[.,]\\d)", "g");
function text(s) {
  if (!/\d \d| {3}|\d {1,3}[CС]|п яти/.test(s)) return s;
  return s
    .replace(/([^\s<>&;]) {3}(?=[^\s<>&])/g, "$1 — ")
    .replace(/п яти(?![а-яіїєґ])/g, "п’яти")
    .replace(/(^|[^\d.,])(\d) (\d,5)(?=\s*(?:рок|год|см))/g, "$1$2–$3").replace(/(\d,5) (\d)(?=\s*(?:рок|год|лет|см))/g, "$1–$2")
    .replace(RANGE, (m, p, a, b, off, all) => {
      if (+a >= +b || (a.length === 1 && b.length === 3)) return m;      // 7 000, 100 80, 1 200
      if (/\d $/.test(all.slice(0, off + p.length))) return m;            // 60 25 30
      return p + a + "–" + b;
    })
    .replace(/(^|\D)([1-9]\d) {1,3}[CС](?=[\s,.;)]|$)/g, "$1$2 °C");
}
const inner = (d) => d.split(/(<!\[CDATA\[|\]\]>|<[^>]*>|&lt;[\s\S]*?&gt;|&[a-z]+;)/).map((x, i) => (i % 2 ? x : text(x))).join("");
exports.text = text;
exports.fix = function (name, t) {
  if (SKIP.test(name) || typeof t !== "string") return t;
  let n = 0;
  const out = t.replace(/(<description[^>]*>)([\s\S]*?)(<\/description[^>]*>)/g, (m, a, d, b) => { const r = inner(d); if (r !== d) n++; return a + r + b; });
  console.log("dash-fix " + name + ": описів " + n); return out;
};
