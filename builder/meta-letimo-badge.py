# 21.12.2026 (Дмитро): Instagram-каталог LETIMO (meta-letimo.xml) —
#  1) на головне фото кожного товару ставиться оливкова плашка «Можна оплатити — Турбота про дитину» у лівому верхньому куті
#     (img/badge-turbota.png, ~38% ширини кадру); готові кадри лежать в img/meta-badge/<ID>.jpg і віддаються через GitHub Pages;
#     оригінальне студійне фото стає першим додатковим;
#  2) описи чистяться для реклами: без таблиці розмірів («|»), без блоку «Часті запитання», без порожніх рядків підряд;
#  3) виправлено заголовок/опис каналу.
# Кадр перегенеровується лише коли змінилося вихідне фото (_data/meta-badge-src.json).
import hashlib, io, json, os, re, sys, urllib.request
from PIL import Image

FEED = os.environ.get("META_OUT", "meta-letimo.xml")
BASE = "https://dklyminc-create.github.io/letimo-feeds/img/meta-badge/"
OUTDIR = "img/meta-badge"
SRCMAP = "_data/meta-badge-src.json"
BADGE = Image.open("img/badge-turbota.png").convert("RGBA")
PAY = "Можна оплатити коштами програми «Турбота про дитину» та «Пакунок малюка»."

os.makedirs(OUTDIR, exist_ok=True)
src = json.load(open(SRCMAP)) if os.path.exists(SRCMAP) else {}

def render(url, out):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 letimo-feeds"})
    im = Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=60).read())).convert("RGBA")
    if max(im.size) > 1600:  # Meta рекомендує ≥1080; тримаємо розумний розмір файлу
        k = 1600 / max(im.size); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    W = im.width
    k = W * 0.38 / BADGE.width
    b = BADGE.resize((round(BADGE.width * k), round(BADGE.height * k)), Image.LANCZOS)
    m = round(W * 0.025)
    im.alpha_composite(b, (m, m))
    im.convert("RGB").save(out, "JPEG", quality=90)

def clean_desc(d):
    for stop in ("Таблиця розмірів", "Часті запитання"):
        i = d.find(stop)
        if i >= 0: d = d[:i]
    lines = [l.rstrip() for l in d.split("\n") if "|" not in l]
    d = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
    if "Турбота про дитину" not in d: d += "\n\n" + PAY
    return d[:4900]

x = open(FEED, encoding="utf8").read()
x = re.sub(r"<description>Власний склад[^<]*</description>", "<description>Власний бренд LETIMO</description>", x, count=1)
x = re.sub(r"<title>LETIMO — Instagram</title>", "<title>LETIMO — власний бренд</title>", x, count=1)
stats = {"items": 0, "new": 0, "cached": 0, "fail": 0}

def item(mo):
    it = mo.group(0); stats["items"] += 1
    pid = re.search(r"<g:id>([^<]+)</g:id>", it).group(1).strip()
    url = re.search(r"<g:image_link>([^<]*)</g:image_link>", it).group(1).strip()
    out = f"{OUTDIR}/{pid}.jpg"
    try:
        if src.get(pid) != url or not os.path.exists(out):
            render(url, out); src[pid] = url; stats["new"] += 1
        else:
            stats["cached"] += 1
        it = it.replace(f"<g:image_link>{url}</g:image_link>",
                        f"<g:image_link>{BASE}{pid}.jpg?v={hashlib.md5(url.encode()).hexdigest()[:8]}</g:image_link>\n\t\t\t<g:additional_image_link>{url}</g:additional_image_link>", 1)
        k = [0]
        it = re.sub(r"\s*<g:additional_image_link>[^<]*</g:additional_image_link>", lambda a: a.group(0) if (k.__setitem__(0, k[0] + 1) or k[0] <= 20) else "", it)
    except Exception as e:
        stats["fail"] += 1; print("badge FAIL", pid, e, file=sys.stderr)
    it = re.sub(r"<g:description>(.*?)</g:description>", lambda d: "<g:description>" + clean_desc(d.group(1)) + "</g:description>", it, count=1, flags=re.S)
    return it

x = re.sub(r"<item>.*?</item>", item, x, flags=re.S)
open(FEED, "w", encoding="utf8").write(x)
json.dump(src, open(SRCMAP, "w"), ensure_ascii=False, indent=0, sort_keys=True)
print("meta-letimo-badge:", stats)
if stats["items"] and stats["fail"] > stats["items"] // 2: sys.exit(1)
