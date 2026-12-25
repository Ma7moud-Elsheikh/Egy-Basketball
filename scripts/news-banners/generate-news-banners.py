#!/usr/bin/env python3
"""Realistic press-style banners for news articles without a real image.

Direction approved 2026-12-25 (trial: empty arena + clipboard/whistle):
photographic, formal journalistic, NO people at all (so no women/girls),
never the site section banners, never the old pale generated artwork in
public/images/generated. Articles with a real image (newsImageBySlug in
src/lib/data/image-map.ts) keep it and are skipped here.

Method: five generated photographic bases (scripts/news-banners/bases/,
all verified people-free) chosen by the article's theme, then per article
a deterministic variant seeded by its slug: focal crop + zoom, optional
mirror, colour grade, category tint, and a formal lower-third carrying
the article's own score / age group / keyword, its context and date.
Every article therefore gets a unique, visibly distinct banner file.

Outputs:
  public/images/news-banners/<slug>.webp   (1200x675)
  src/lib/data/news-banner-map.ts          (slug -> banner path)
  scripts/news-banners/manifest.json       (audit: base/token per slug)
"""

import hashlib
import json
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFont

ROOT = Path(__file__).resolve().parents[2]
BASES = ROOT / "scripts/news-banners/bases"
OUT_DIR = ROOT / "public/images/news-banners"
W, H = 1200, 675

FONT_BIG = "/usr/share/fonts/truetype/noto/NotoKufiArabic-ExtraBold.ttf"
FONT_MED = "/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf"
FONT_SMALL = "/usr/share/fonts/truetype/noto/NotoSansArabic-SemiBold.ttf"
# Arabic fonts here have no Latin/dash glyphs; scores and the wordmark use this.
FONT_LATIN = "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"

MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
          "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"]
CATEGORIES = {
    "news-cat-results": "نتائج",
    "news-cat-international": "بطولات دولية",
    "news-cat-pros": "محترفون بالخارج",
    "news-cat-youth": "ناشئون",
    "news-cat-general": "أخبار عامة",
}
# Formal navy/orange family; a restrained tint shift per category.
TINTS = {
    "news-cat-results": (255, 122, 26),
    "news-cat-international": (24, 64, 140),
    "news-cat-pros": (90, 60, 160),
    "news-cat-youth": (0, 128, 128),
    "news-cat-general": (30, 50, 90),
}
AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def norm(text: str) -> str:
    return text.translate(AR_DIGITS)


def extract_score(title: str):
    t = norm(title)
    for m in re.finditer(r"(\d{2,3})\s*(?:مقابل|[-–—])\s*(\d{2,3})", t):
        a, b = int(m.group(1)), int(m.group(2))
        tail = t[m.end():m.end() + 14]
        if a >= 1000 or b >= 1000 or a < 10 or b < 10:
            continue
        if any(month in tail for month in MONTHS):  # a date range, not a score
            continue
        if a > 199 or b > 199:
            continue
        return f"{a} - {b}"
    return None


def extract_age(title: str):
    t = norm(title)
    m = re.search(r"تحت\s*(\d{1,2})", t) or re.search(
        r"(?:ناشئات|ناشئين|ناشئون|شباب|شابات|بنات|أولاد|بنين)\s+(\d{1,2})\b", t
    ) or re.search(r"\b(\d{1,2})\s*سنة", t)
    if m and int(m.group(1)) in (10, 11, 12, 13, 14, 16, 18, 20):
        return int(m.group(1))
    return None


def extract_gender(title: str):
    for word in ("ناشئات", "ناشئين", "شابات", "شباب", "سيدات", "رجال", "بنات", "أولاد", "بنين", "براعم"):
        if word in title:
            return word
    return None


KEYWORDS = [
    (("تأجيل", "مؤجلة"), "تأجيل المباريات"),
    (("إلغاء",), "إلغاء المباريات"),
    (("يعاقب", "عقوبات", "إيقاف"), "عقوبات انضباطية"),
    (("يستدعي", "للتحقيق", "تحقيق"), "تحقيق رسمي"),
    (("إصابة", "الرباط الصليبي"), "إصابة"),
    (("قرعة",), "القرعة"),
    (("بطل", "بطلة", "يتوج", "تتويج", "منصة التتويج", "يحرز لقب", "يحصد اللقب"), "بطل"),
    (("قبل النهائي", "نصف نهائي", "قبل نهائي"), "قبل النهائي"),
    (("نهائي", "نهائيات"), "النهائي"),
    (("دورة التدريب", "دورة تدريبية"), "دورة تدريبية"),
    (("التطوع",), "باب التطوع"),
    (("تشجيع", "جماهير"), "أجواء الجماهير"),
    (("يضم", "تدعيمات", "يتفق مع", "صفقة"), "تدعيم جديد"),
    (("صدارة", "يتصدر", "المتصدر", "أوائل", "تتصدر"), "الصدارة"),
    (("جدول الترتيب", "الترتيب"), "جدول الترتيب"),
    (("المباريات القادمة", "مواعيد"), "مواعيد المباريات"),
    (("نتائج",), "النتائج"),
    (("تأهل", "يتأهل", "المتأهلون", "يتأهلون"), "التأهل"),
    (("ينطلق", "انطلاق", "يبدآن"), "الانطلاق"),
    (("ختام",), "الختام"),
    (("تحليل", "فيديو"), "تحليل"),
    (("بالأرقام", "قراءة في"), "بالأرقام"),
    (("يلاقي", "أمام", "وجهًا لوجه", "مواجهة", "يقابل", "ضد"), "مواجهة مرتقبة"),
    (("فوز", "يفوز", "ينتصر", "يهزم", "يتغلب", "انتصار"), "فوز"),
]


def extract_keyword(title: str):
    for needles, label in KEYWORDS:
        if any(n in title for n in needles):
            return label
    return None


CONTEXTS = [
    (("WBLA", "بطولة إفريقيا للأندية", "بطولة أفريقيا للأندية", "بطولة إفريقيا لسيدات",
      "بطولة إفريقيا للسيدات", "إفريقيا للأندية"), "بطولة إفريقيا للأندية"),
    (("كأس أفريقيا", "كأس إفريقيا"), "كأس أفريقيا"),
    (("كأس العالم",), "كأس العالم"),
    (("كأس السوبر",), "كأس السوبر"),
    (("دوري المرتبط", "المرتبط"), "دوري المرتبط"),
    (("الممتاز (ب)", "الممتاز ب"), "الدوري الممتاز (ب)"),
    (("أليانز الممتاز", "الممتاز رجال", "دوري الممتاز"), "الدوري الممتاز"),
    (("دوري السوبر", "سوبر ناشئات", "سوبر تحت"), "دوري السوبر"),
    (("ميني باسكت", "البراعم", "براعم"), "الميني باسكت"),
    (("جامعة طنطا",), "جامعة طنطا"),
    (("الشهيد الرفاعي", "أولمبياد الجامعات"), "أولمبياد الجامعات"),
    (("الدقهلية", "دمياط"), "منطقة الدقهلية ودمياط"),
    (("الإسكندرية", "الاسكندرية"), "منطقة الإسكندرية"),
    (("القاهرة",), "منطقة القاهرة"),
    (("الجيزة",), "منطقة الجيزة"),
    (("الغربية",), "منطقة الغربية"),
    (("البحيرة",), "منطقة البحيرة"),
    (("الشرقية",), "منطقة الشرقية"),
    (("بورسعيد",), "فرع بورسعيد"),
    (("السويس", "الإسماعيلية"), "السويس والإسماعيلية"),
    (("قنا", "الأقصر", "البحر الأحمر"), "قنا والأقصر والبحر الأحمر"),
    (("طنطا",), "طنطا"),
    (("الاتحاد العربي",), "الاتحاد العربي"),
    (("اتحاد السلة", "الاتحاد يعلن", "لجنة"), "اتحاد كرة السلة"),
]


def extract_context(title: str):
    for needles, label in CONTEXTS:
        if any(n in title for n in needles):
            return label
    return None


OFFICIAL = ("تأجيل", "إلغاء", "يعاقب", "يستدعي", "تحقيق", "تعليمات", "قرعة",
            "يعلن", "إعلان", "دورة", "تطوع", "نظام", "مجموعت", "جدول",
            "مواعيد", "القادمة", "أوائل", "ترتيب", "صدارة", "يحدد", "تعديل",
            "إصابة", "وكالة", "لجنة", "رئيسًا", "التشكيل")


def pick_base(article, score, seed: int) -> str:
    title = article["title"]
    if "3×3" in title or "3x3" in title or "الكراسي المتحركة" in title:
        return "base-outdoor-3x3"
    if any(n in title for n in ("ميني باسكت", "براعم", "الملاعب المفتوحة", "ملاعب كلية")):
        return "base-outdoor-3x3"
    if any(n in title for n in OFFICIAL):
        return "base-official-arena" if seed % 2 == 0 else "base-scoreboard"
    if any(n in title for n in ("بطل", "بطلة", "يتوج", "تتويج", "منصة التتويج",
                                 "يحرز لقب", "يحصد اللقب", "يحصد المركز")):
        return "base-trophy"
    if any(n in title for n in ("نهائي", "نهائيات", "كأس السوبر")):
        return "base-trophy" if seed % 2 == 0 else "base-hoop"
    if score:
        return "base-hoop" if seed % 2 == 0 else "base-scoreboard"
    return ("base-hoop", "base-scoreboard", "base-official-arena")[seed % 3]


def variant(base_img: Image.Image, seed_bytes: bytes) -> Image.Image:
    img = base_img
    if seed_bytes[0] % 2 == 0:
        img = img.transpose(Image.FLIP_LEFT_RIGHT)
    zoom = 1.08 + (seed_bytes[1] / 255) * 0.42
    cw, ch = int(W * zoom), int(H * zoom)
    scale = max(cw / img.width, ch / img.height)
    resized = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
    fx = seed_bytes[2] / 255
    fy = seed_bytes[3] / 255
    x = int((resized.width - cw) * fx)
    y = int((resized.height - ch) * fy)
    img = resized.crop((x, y, x + cw, y + ch)).resize((W, H), Image.LANCZOS)
    # Slight per-article tilt so series articles never share a framing.
    angle = ((seed_bytes[7] / 255) - 0.5) * 3.0
    big = img.resize((round(W * 1.07), round(H * 1.07)), Image.LANCZOS)
    big = big.rotate(angle, resample=Image.BICUBIC)
    bx, by = (big.width - W) // 2, (big.height - H) // 2
    img = big.crop((bx, by, bx + W, by + H))
    img = ImageEnhance.Color(img).enhance(1.02 + (seed_bytes[4] % 5) * 0.03)
    img = ImageEnhance.Contrast(img).enhance(1.0 + (seed_bytes[5] % 4) * 0.025)
    img = ImageEnhance.Brightness(img).enhance(0.97 + (seed_bytes[6] % 4) * 0.02)
    return img


def draw_banner(article) -> tuple[Image.Image, dict]:
    title = article["title"]
    seed_bytes = hashlib.sha256(article["slug"].encode()).digest()
    seed = int.from_bytes(seed_bytes[:4], "big")
    score = extract_score(title)
    age = extract_age(title)
    gender = extract_gender(title)
    keyword = extract_keyword(title)
    context = extract_context(title)
    base_name = pick_base(article, score, seed)
    base = Image.open(BASES / f"{base_name}.webp").convert("RGB")
    img = variant(base, seed_bytes).convert("RGBA")

    # Category tint, diagonal, restrained.
    tint = Image.new("RGBA", (W, H), TINTS[article["categoryId"]] + (0,))
    alpha = Image.linear_gradient("L").resize((W, H)).rotate(90, expand=False)
    alpha = alpha.point(lambda v: int(v * 0.16))
    tint.putalpha(alpha)
    img = Image.alpha_composite(img, tint)

    # Bottom navy gradient for the lower-third.
    grad = Image.new("RGBA", (W, H), (6, 18, 40, 0))
    ga = Image.new("L", (1, H))
    for yy in range(H):
        t = max(0.0, (yy / H - 0.52) / 0.48)
        ga.putpixel((0, yy), int(215 * t * t))
    grad.putalpha(ga.resize((W, H)))
    img = Image.alpha_composite(img, grad)

    draw = ImageDraw.Draw(img)
    # Diagonal accent strokes, top-right corner (wordmark sits top-left).
    for i, (col, wd) in enumerate((((255, 122, 26, 230), 10), ((255, 255, 255, 160), 5))):
        off = i * 26
        draw.line([(W - off, 120), (W - off - 120, 0)], fill=col, width=wd)

    # Small formal wordmark chip, top-left under the accents.
    chip_font = ImageFont.truetype(FONT_LATIN, 25)
    label = "Egy Basketball"
    tw = draw.textlength(label, font=chip_font)
    draw.rounded_rectangle([28, 30, 28 + tw + 36, 82], radius=26, fill=(6, 18, 40, 190))
    draw.text((28 + 18, 42), label, font=chip_font, fill=(255, 255, 255, 255))

    # Lower-third text (right-aligned, RTL).
    if score:
        big, big_is_score = score, True
    elif "3×3" in title or "3x3" in title:
        big, big_is_score = "3x3", True
    elif age:
        big, big_is_score = f"تحت {age} سنة", False
    elif keyword:
        big, big_is_score = keyword, False
    else:
        big, big_is_score = CATEGORIES[article["categoryId"]], False

    parts = []
    if keyword and keyword != big:
        parts.append(keyword)
    if context:
        parts.append(context)
    if age and not big.startswith("تحت"):
        parts.append(f"تحت {age} سنة")
    if gender and gender not in " ".join(parts):
        parts.append(gender)
    secondary = " - ".join(dict.fromkeys(parts))

    published = article["publishedAt"][:10]
    year, month, day = (int(p) for p in published.split("-"))
    tertiary = f"{CATEGORIES[article['categoryId']]} - {day} {MONTHS[month - 1]} {year}"

    right = W - 56
    big_size = 92 if big_is_score else (76 if len(big) <= 12 else 62)
    big_path = FONT_LATIN if big_is_score else FONT_BIG
    big_font = ImageFont.truetype(big_path, big_size)
    while draw.textlength(big, font=big_font, direction="rtl", language="ar") > W - 160 and big_size > 40:
        big_size -= 6
        big_font = ImageFont.truetype(big_path, big_size)
    med_size = 34
    med_font = ImageFont.truetype(FONT_MED, med_size)
    while secondary and draw.textlength(secondary, font=med_font, direction="rtl", language="ar") > W - 160 and med_size > 22:
        med_size -= 3
        med_font = ImageFont.truetype(FONT_MED, med_size)
    small_font = ImageFont.truetype(FONT_SMALL, 26)

    # Orange accent bar at the right edge of the text block.
    block_bottom = H - 44
    accent = ((255, 122, 26), (255, 176, 32), (0, 184, 184), (255, 255, 255))[seed_bytes[8] % 4]
    draw.rectangle([right + 18, block_bottom - 168, right + 28, block_bottom], fill=accent + (255,))

    y = block_bottom
    draw.text((right, y), tertiary, font=small_font, fill=(255, 255, 255, 205),
              anchor="rs", direction="rtl", language="ar")
    y -= 44
    if secondary:
        draw.text((right, y), secondary, font=med_font, fill=(255, 214, 170, 255),
                  anchor="rs", direction="rtl", language="ar")
        y -= med_size + 16
    if big_is_score:
        draw.text((right, y), big, font=big_font, fill=(255, 255, 255, 255), anchor="rs")
    else:
        draw.text((right, y), big, font=big_font, fill=(255, 255, 255, 255),
                  anchor="rs", direction="rtl", language="ar")

    info = {"base": base_name, "big": big, "secondary": secondary, "tertiary": tertiary}
    return img.convert("RGB"), info


def main() -> None:
    news = json.loads((ROOT / "src/data/imported/news.json").read_text(encoding="utf-8"))
    image_map = (ROOT / "src/lib/data/image-map.ts").read_text(encoding="utf-8")
    real_slugs = set(re.findall(r'"(news-[^"]+)":\s*"/images/news/', image_map))
    todo = [a for a in news if a["slug"] not in real_slugs]
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    manifest = {}
    for article in todo:
        img, info = draw_banner(article)
        out = OUT_DIR / f"{article['slug']}.webp"
        img.save(out, "WEBP", quality=76, method=6)
        manifest[article["slug"]] = {**info, "file": f"/images/news-banners/{out.name}",
                                     "bytes": out.stat().st_size}

    lines = [
        "// Realistic press-style news banners (scripts/news-banners/), one unique",
        "// file per article that has no real image. Articles with a real image keep",
        "// it via newsImageBySlug; the old pale generated artwork and the site",
        "// section banners are never used for news. No people in any banner.",
        "//",
        "// INTERNAL: only files inside src/lib/data may import this module.",
        "",
        "export const newsBannerImageBySlug: Readonly<Record<string, string>> = {",
    ]
    for slug in sorted(manifest):
        lines.append(f'    "{slug}": "{manifest[slug]["file"]}",')
    lines.append("};")
    lines.append("")
    (ROOT / "src/lib/data/news-banner-map.ts").write_text("\n".join(lines), encoding="utf-8")
    (ROOT / "scripts/news-banners/manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")

    total = sum(m["bytes"] for m in manifest.values())
    bases = {}
    for m in manifest.values():
        bases[m["base"]] = bases.get(m["base"], 0) + 1
    print(f"banners: {len(manifest)}  real kept: {len(real_slugs)}  total MB: {total / 1e6:.1f}")
    print("bases:", bases)


if __name__ == "__main__":
    main()
