#!/usr/bin/env python3
"""Generate a unique branded image for every entity with no real image.

Mahmoud's original instruction (image collection, 2026-12): anything with
no image gets a generated one. Site banners (hero/arena/court/hoop) are
for site sections/page headers only and must never be reused as a news
banner. Generated club/team badges are generic branded artwork with the
entity name — never presented as an official crest. No people at all.
"""
import hashlib, json, math, os, random, re, textwrap
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "src/data/imported")
OUT = os.path.join(ROOT, "public/images/generated")
FONT_B = "/usr/share/fonts/truetype/noto/NotoKufiArabic-Bold.ttf"
FONT_R = "/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf"
NAVY = [(7, 17, 38), (10, 25, 52), (13, 34, 66), (8, 20, 44)]
ORANGE = (249, 115, 22)

def load(name):
    with open(os.path.join(DATA, f"{name}.json"), encoding="utf-8") as f:
        return json.load(f)

def section(src, name):
    m = re.search(rf"export const {name}[^=]*= \{{(.*?)\n\}};", src, re.S)
    return {(a or b): c for a, b, c in
            re.findall(r'^\s*(?:"([^"]+)"|(\w+)):\s*"([^"]+)"', m.group(1), re.M)}

REGIONS = ["قنا والأقصر والبحر الأحمر", "الدقهلية ودمياط", "السويس والإسماعيلية",
           "أولمبياد الجامعات المصرية", "كفر الشيخ", "غير محدد", "الإسكندرية",
           "القاهرة", "الجيزة", "الشرقية", "الغربية", "البحيرة", "بورسعيد",
           "أسيوط", "إفريقيا"]

def club_display(raw):
    m = re.match(r"^(.*?)\s+(\d+)\s*فريق$", raw.strip())
    if not m:
        return raw.strip()
    base = m.group(1).strip()
    for region in REGIONS:
        if base.endswith(" " + region):
            return base[: -(len(region) + 1)].strip() or raw.strip()
    return raw.strip()

def rng(seed):
    return random.Random(int(hashlib.sha256(seed.encode()).hexdigest()[:12], 16))

def canvas(w, h, seed):
    r = rng(seed)
    top, bottom = r.choice(NAVY), r.choice(NAVY)
    img = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(img, "RGBA")
    for y in range(h):
        t = y / max(h - 1, 1)
        d.line([(0, y), (w, y)], fill=tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    # seeded decoration: arcs, ball, stripes, dots — unique per entity
    cx, cy = r.uniform(0.65, 1.05) * w, r.uniform(-0.15, 0.45) * h
    for i in range(r.randint(3, 6)):
        rad = (0.18 + 0.13 * i) * w
        d.ellipse([cx - rad, cy - rad, cx + rad, cy + rad],
                  outline=ORANGE + (70 + 25 * i,), width=max(2, w // 180))
    bx, by, br = r.uniform(0.04, 0.16) * w, r.uniform(0.68, 0.95) * h, r.uniform(0.07, 0.12) * w
    d.ellipse([bx - br, by - br, bx + br, by + br], fill=ORANGE + (235,))
    d.arc([bx - br, by - br, bx + br, by + br], 0, 360, fill=(90, 35, 5, 255), width=max(2, w // 220))
    d.line([(bx - br, by), (bx + br, by)], fill=(90, 35, 5, 255), width=max(2, w // 220))
    d.line([(bx, by - br), (bx, by + br)], fill=(90, 35, 5, 255), width=max(2, w // 220))
    d.arc([bx - br * 1.4, by - br, bx - br * 0.2, by + br], -70, 70, fill=(90, 35, 5, 255), width=max(2, w // 220))
    d.arc([bx + br * 0.2, by - br, bx + br * 1.4, by + br], 110, 250, fill=(90, 35, 5, 255), width=max(2, w // 220))
    for i in range(r.randint(4, 9)):
        x = r.uniform(0, w)
        d.line([(x, h), (x + r.uniform(0.1, 0.35) * w, 0)], fill=(255, 255, 255, 18), width=max(2, w // 160))
    for _ in range(60):
        x, y, s = r.uniform(0, w), r.uniform(0, h), r.uniform(1, 3.5)
        d.ellipse([x, y, x + s, y + s], fill=(255, 255, 255, r.randint(30, 110)))
    d.rectangle([0, h - max(6, h // 60), w, h], fill=ORANGE)
    return img

def fit_font(draw, text, max_w, start, path=FONT_B):
    size = start
    while size > 14:
        font = ImageFont.truetype(path, size)
        if draw.textlength(text, font=font, direction="rtl", language="ar") <= max_w:
            return font
        size -= 4
    return ImageFont.truetype(path, 14)

def wrap(draw, text, max_w, size):
    words, lines, cur = text.split(), [], ""
    for word in words:
        trial = f"{cur} {word}".strip()
        font = ImageFont.truetype(FONT_B, size)
        if draw.textlength(trial, font=font, direction="rtl", language="ar") <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur); cur = word
    if cur:
        lines.append(cur)
    return lines[:4]

def banner(path, seed, kicker, title):
    title = re.sub(r"[A-Za-z][A-Za-z0-9.]*", "", title).replace("  ", " ").strip(" -–—") or "كرة السلة المصرية"
    w, h = 800, 450
    img = canvas(w, h, seed)
    d = ImageDraw.Draw(img, "RGBA")
    d.rounded_rectangle([w - 300, 34, w - 40, 82], 24, fill=ORANGE)
    kf = fit_font(d, kicker, 250, 30, FONT_R)
    d.text((w - 170, 58), kicker, font=kf, fill=(255, 255, 255),
           anchor="mm", direction="rtl", language="ar")
    size = 58
    lines = wrap(d, title, 620, size)
    while len(lines) > 3 and size > 30:
        size -= 6; lines = wrap(d, title, 620, size)
    font = ImageFont.truetype(FONT_R, size)
    y = h * 0.52 - (len(lines) - 1) * (size * 0.62)
    for line in lines:
        d.text((w - 48, y), line, font=font, fill=(255, 255, 255),
               anchor="rm", direction="rtl", language="ar",
               stroke_width=2, stroke_fill=(5, 12, 28))
        y += size * 1.24
    d.text((w - 48, h - 44), "Egy Basketball", font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 22),
           fill=(255, 200, 160), anchor="rm")
    img.save(path, "WEBP", quality=70)

def badge(path, seed, name):
    name = re.sub(r"[A-Za-z][A-Za-z0-9.]*", "", name).strip() or name
    w = h = 256
    img = canvas(w, h, seed)
    d = ImageDraw.Draw(img, "RGBA")
    d.ellipse([34, 34, w - 34, h - 34], outline=ORANGE + (255,), width=8)
    d.ellipse([48, 48, w - 48, h - 48], outline=(255, 255, 255, 90), width=3)
    size = 32
    lines = wrap(d, name, 155, size)
    while len(lines) > 3 and size > 22:
        size -= 4; lines = wrap(d, name, 155, size)
    font = ImageFont.truetype(FONT_B, size)
    y = h / 2 - (len(lines) - 1) * size * 0.62
    for line in lines:
        d.text((w / 2, y), line, font=font, fill=(255, 255, 255), anchor="mm",
               direction="rtl", language="ar", stroke_width=2, stroke_fill=(5, 12, 28))
        y += size * 1.24
    img.save(path, "WEBP", quality=78)

def safe(slug):
    return re.sub(r"[^A-Za-z0-9._-]+", "-", slug).strip("-") or hashlib.sha1(slug.encode()).hexdigest()[:12]

def main():
    src = open(os.path.join(ROOT, "src/lib/data/image-map.ts"), encoding="utf-8").read()
    club_map = section(src, "clubLogoByName")
    comp_map = section(src, "competitionLogoBySlug")
    news_map = section(src, "newsImageBySlug")
    clubs, teams, comps = load("clubs"), load("teams"), load("competitions")
    articles, venues, govs = load("news"), load("venues"), load("governorates")
    cats = {c["id"]: c["name"] for c in load("news-categories")}
    for sub in ["news", "clubs", "teams", "competitions", "venues", "zones", "sections"]:
        os.makedirs(os.path.join(OUT, sub), exist_ok=True)

    inventory, generated = {}, {"news": {}, "clubs": {}, "teams": {},
                                "competitions": {}, "venues": {}, "zones": {}}

    missing_news = [a for a in articles if a["slug"] not in news_map]
    for a in missing_news:
        fn = safe(a["slug"]) + ".webp"
        banner(os.path.join(OUT, "news", fn), "news:" + a["slug"],
               cats.get(a.get("categoryId"), "أخبار"), a["title"])
        generated["news"][a["slug"]] = f"/images/generated/news/{fn}"
    inventory["news"] = {"total": len(articles), "real": len(articles) - len(missing_news),
                         "generated": len(missing_news)}

    club_logo = {}
    missing_clubs = []
    for c in clubs:
        logo = c.get("logoUrl") or club_map.get(club_display(c["name"]))
        club_logo[c["id"]] = logo
        if not logo:
            missing_clubs.append(c)
    for c in missing_clubs:
        fn = safe(c["slug"]) + ".webp"
        badge(os.path.join(OUT, "clubs", fn), "club:" + c["slug"],
              club_display(c["name"]) or "نادي كرة سلة")
        generated["clubs"][c["slug"]] = f"/images/generated/clubs/{fn}"
        club_logo[c["id"]] = generated["clubs"][c["slug"]]
    inventory["clubs"] = {"total": len(clubs), "real": len(clubs) - len(missing_clubs),
                          "generated": len(missing_clubs)}

    missing_teams = [t for t in teams
                     if not t.get("logoUrl") and t["name"] not in club_map
                     and not (t.get("clubId") and club_logo.get(t["clubId"])
                              and not str(club_logo[t["clubId"]]).startswith("/images/generated/"))]
    # Teams whose club only has a generated badge get their own badge too;
    # teams with a real club crest keep inheriting it.
    own = [t for t in missing_teams]
    for t in own:
        fn = safe(t["slug"]) + ".webp"
        badge(os.path.join(OUT, "teams", fn), "team:" + t["slug"], t["name"])
        generated["teams"][t["slug"]] = f"/images/generated/teams/{fn}"
    inventory["teams"] = {"total": len(teams),
                          "real_or_inherited_real": len(teams) - len(own),
                          "generated": len(own)}

    missing_comp = [c for c in comps if not c.get("logoUrl") and c["slug"] not in comp_map]
    for c in missing_comp:
        fn = safe(c["slug"]) + ".webp"
        banner(os.path.join(OUT, "competitions", fn), "comp:" + c["slug"], "بطولة", c["name"])
        generated["competitions"][c["slug"]] = f"/images/generated/competitions/{fn}"
    inventory["competitions"] = {"total": len(comps),
                                 "real": len(comps) - len(missing_comp),
                                 "generated": len(missing_comp)}

    for v in venues:
        fn = safe(v["slug"]) + ".webp"
        banner(os.path.join(OUT, "venues", fn), "venue:" + v["slug"], "ملعب", v["name"])
        generated["venues"][v["slug"]] = f"/images/generated/venues/{fn}"
    inventory["venues"] = {"total": len(venues), "real": 0, "generated": len(venues)}

    for g in govs:
        fn = safe(g["slug"]) + ".webp"
        banner(os.path.join(OUT, "zones", fn), "zone:" + g["slug"], "منطقة", g["name"])
        generated["zones"][g["slug"]] = f"/images/generated/zones/{fn}"
    inventory["zones"] = {"total": len(govs), "real": 0, "generated": len(govs)}

    sections = ["أكاديمية العودة للسلة", "ارجع للباسكت", "سجّل نفسك في الدليل",
                "سجّل ملعبك أو أكاديميتك", "الفرص", "تعلّم كرة السلة",
                "الأساسيات", "المهارات", "القوانين باختصار", "السلامة والإصابات",
                "البطولات", "الأندية", "الأخبار"]
    section_map = {}
    for title in sections:
        fn = hashlib.sha1(title.encode()).hexdigest()[:12] + ".webp"
        banner(os.path.join(OUT, "sections", fn), "section:" + title, "Egy Basketball", title)
        section_map[title] = f"/images/generated/sections/{fn}"
    inventory["sections"] = {"total": len(sections), "generated": len(sections)}

    def ts_map(name, mapping):
        lines = [f"export const {name}: Readonly<Record<string, string>> = {{"]
        for k in sorted(mapping):
            lines.append(f"    {json.dumps(k, ensure_ascii=False)}: {json.dumps(mapping[k])},")
        lines.append("};")
        return "\n".join(lines)

    ts = ["// GENERATED entity images (scripts/generate-entity-images.py).",
          "// Every entity with no real image gets its own generated branded",
          "// artwork — site banners are never reused as news/entity images,",
          "// and generated badges are not official crests. No people.",
          ""]
    ts.append(ts_map("generatedNewsImageBySlug", generated["news"])); ts.append("")
    ts.append(ts_map("generatedClubLogoBySlug", generated["clubs"])); ts.append("")
    ts.append(ts_map("generatedTeamLogoBySlug", generated["teams"])); ts.append("")
    ts.append(ts_map("generatedCompetitionImageBySlug", generated["competitions"])); ts.append("")
    ts.append(ts_map("generatedVenueImageBySlug", generated["venues"])); ts.append("")
    ts.append(ts_map("generatedZoneImageBySlug", generated["zones"])); ts.append("")
    ts.append(ts_map("generatedSectionImageByTitle", section_map)); ts.append("")
    with open(os.path.join(ROOT, "src/lib/data/generated-image-map.ts"), "w", encoding="utf-8") as f:
        f.write("\n".join(ts))
    with open(os.path.join(OUT, "INVENTORY.json"), "w", encoding="utf-8") as f:
        json.dump({"inventory": inventory, "generated": generated,
                   "sections": section_map}, f, ensure_ascii=False, indent=1)
    print(json.dumps(inventory, ensure_ascii=False, indent=1))

if __name__ == "__main__":
    main()
