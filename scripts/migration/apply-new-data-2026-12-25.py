#!/usr/bin/env python3
"""Apply new-data-from-client-site-2026-12-23.json into src/data/imported.

Rules (Mahmoud, 2026-12-23): link to existing data, every team to its club
where the club is uniquely documented, never invent data, ambiguous identity
is documented not guessed. Idempotent: records already present (by id /
sourceUrl / slug) are skipped, so a re-run adds nothing.

Usage: python3 scripts/migration/apply-new-data-2026-12-25.py <new-data.json>
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "src" / "data" / "imported"
SOURCE_NAME = "Egy Basketball"
UPDATED_AT = "2026-12-25T00:00:00.000Z"
SCORING = {"winPoints": 2, "lossPoints": 1, "forfeitPoints": 0,
           "awardedWinPoints": 2, "awardedLossPoints": 1}
TIE = ["league_points", "head_to_head", "wins", "score_diff", "scored", "name"]


def load(name):
    return json.loads((DATA / f"{name}.json").read_text(encoding="utf-8"))


def save(name, value):
    # Keep each file's existing indentation so diffs stay reviewable.
    indent = 2 if name in ("news", "published-standings") else 1
    (DATA / f"{name}.json").write_text(
        json.dumps(value, ensure_ascii=False, indent=indent) + "\n", encoding="utf-8")


def norm(text):
    text = (text or "").strip()
    for a, b in [("أ", "ا"), ("إ", "ا"), ("آ", "ا"), ("ة", "ه"), ("ى", "ي")]:
        text = text.replace(a, b)
    return re.sub(r"\s+", " ", text)


def slugify_source(path):
    return Path(path).stem  # /p/club-c376.html -> club-c376


def main():
    new = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    clubs = load("clubs"); teams = load("teams"); comps = load("competitions")
    seasons = load("seasons"); stages = load("stages"); groups = load("groups")
    matches = load("matches"); news = load("news"); venues = load("venues")
    parts = load("participations"); standings = load("published-standings")
    govs = load("governorates")
    report = {"added": {}, "updatedMatches": 0, "skipped": [], "ambiguous": []}

    def bump(key, n=1):
        report["added"][key] = report["added"].get(key, 0) + n

    club_by_id = {c["id"]: c for c in clubs}
    club_by_source = {c.get("sourcePath"): c for c in clubs if c.get("sourcePath")}
    # --- new clubs -------------------------------------------------------
    for item in new["newClubs"]:
        cid = slugify_source(item["sourcePath"])
        if cid in club_by_id:
            # Same source slug already present under a polluted card name
            # (e.g. club-c376 "الليثي الإسكندرية 1 فريق"): adopt the
            # documented name/source instead of duplicating the club.
            existing = club_by_id[cid]
            if existing["name"] != item["name"] or \
                    existing.get("sourcePath") != item["sourcePath"]:
                existing["name"] = item["name"]
                existing["sourcePath"] = item["sourcePath"]
                bump("clubsRenamed")
            club_by_source[item["sourcePath"]] = existing
            continue
        club = {"id": cid, "slug": cid, "name": item["name"], "nameEn": None,
                "governorateId": None, "city": None, "description": None,
                "logoUrl": None, "sourcePath": item["sourcePath"]}
        clubs.append(club); club_by_id[cid] = club
        club_by_source[item["sourcePath"]] = club; bump("clubs")

    clubs_by_name = {}
    for c in clubs:
        clubs_by_name.setdefault(norm(c["name"]), []).append(c)

    def unique_club(name, candidates):
        if len(candidates) == 1 and candidates[0] in club_by_id:
            return candidates[0]
        same = clubs_by_name.get(norm(name), [])
        if len(same) == 1:
            return same[0]["id"]
        return None

    # --- new venues (يُعلن لاحقاً is not a venue) -------------------------
    alex = next(g["id"] for g in govs if g["name"] == "الإسكندرية")
    venue_by_id = {v["id"]: v for v in venues}
    for item in new["newVenues"]:
        if norm(item["name"]) == norm("يُعلن لاحقاً"):
            report["skipped"].append(f"venue placeholder {item['sourcePath']}")
            continue
        vid = slugify_source(item["sourcePath"])  # v-250
        if vid in venue_by_id:
            continue
        # Source venue pages name Alexandria in their share text
        # (parsed-nonmatch.json of the 2026-12-23 fetch).
        venue = {"id": vid, "slug": vid, "name": item["name"], "address": "",
                 "area": None, "governorateId": alex, "latitude": None,
                 "longitude": None, "mapUrl": None,
                 "description": "ملعب مباريات كما هو منشور في مصدر العميل."}
        venues.append(venue); venue_by_id[vid] = venue; bump("venues")
    venues_by_name = {}
    for v in venues:
        venues_by_name.setdefault(norm(v["name"]), []).append(v)

    def venue_id_for(name, existing):
        if existing and existing in venue_by_id:
            return existing
        same = venues_by_name.get(norm(name), []) if name else []
        return same[0]["id"] if len(same) == 1 else None

    # --- competitions ----------------------------------------------------
    comp_by_id = {c["id"]: c for c in comps}
    premier_women_id = "comp-premier-women-league-2026-2027"
    if premier_women_id not in comp_by_id:
        comp = {"id": premier_women_id, "slug": "premier-women-league-2026-2027",
                "name": "الدوري الممتاز سيدات", "nameEn": None,
                "gender": "female", "scope": "national", "ageGroup": None,
                "governorateId": None, "logoUrl": None,
                "description": "الدوري الممتاز سيدات كما هو مسمى في مصدر العميل (صفحة مرحلة النهائي st-325)؛ مختلف عن دوري المرتبط سيدات."}
        comps.append(comp); comp_by_id[premier_women_id] = comp; bump("competitions")

    season_by_id = {s["id"]: s for s in seasons}
    seasons_by_comp = {}
    for s in seasons:
        seasons_by_comp.setdefault(s["competitionId"], []).append(s)

    def current_season(comp_id):
        existing = seasons_by_comp.get(comp_id, [])
        for s in existing:
            if s.get("isCurrent"):
                return s
        if existing:
            return sorted(existing, key=lambda s: s["label"])[-1]
        season = {"id": f"season-{comp_by_id[comp_id]['slug']}-2026-2027",
                  "competitionId": comp_id, "label": "2026/2027",
                  "startDate": None, "endDate": None, "isCurrent": True}
        seasons.append(season); season_by_id[season["id"]] = season
        seasons_by_comp.setdefault(comp_id, []).append(season); bump("seasons")
        return season

    stage_by_id = {s["id"]: s for s in stages}
    stage_by_source = {s.get("sourcePath"): s for s in stages if s.get("sourcePath")}
    groups_by_stage = {}
    for g in groups:
        groups_by_stage.setdefault(g["stageId"], []).append(g)
    group_by_id = {g["id"]: g for g in groups}

    def group_for_match(match, comp_id):
        """Existing stage by sourcePath, else create stage+main group from
        the documented stage label; no stage source -> competition main
        group (first existing group of the current season)."""
        season = current_season(comp_id)
        src = match.get("stageSourcePath")
        if src and src in stage_by_source:
            stage = stage_by_source[src]
            if stage["seasonId"] == season["id"] or True:
                stage_groups = groups_by_stage.get(stage["id"], [])
                if stage_groups:
                    return sorted(stage_groups, key=lambda g: g["order"])[0]
        if src:
            stage_id = f"stage-{slugify_source(src)}"
            if stage_id not in stage_by_id:
                order = 1 + max([s["order"] for s in stages
                                 if s["seasonId"] == season["id"]], default=0)
                label = match.get("stageLabel") or "مرحلة"
                stage = {"id": stage_id, "seasonId": season["id"], "name": label,
                         "type": "placement" if "تحديد" in label else
                                 "knockout" if any(k in label for k in
                                                   ("نهائي", "ثمانية", "إقصائ", "فاصلة")) else "league",
                         "order": order, "scoringRules": SCORING, "tieBreakers": TIE,
                         "linkedStageId": None, "sourcePath": src}
                stages.append(stage); stage_by_id[stage_id] = stage
                stage_by_source[src] = stage; bump("stages")
            stage = stage_by_id[stage_id]
            stage_groups = groups_by_stage.get(stage["id"], [])
            if not stage_groups:
                group = {"id": f"group-{slugify_source(src)}-main",
                         "stageId": stage["id"], "name": "المجموعة الرئيسية",
                         "order": 1, "zones": [], "isProvisional": False,
                         "notes": ["جدول محسوب من النتائج المسجلة حتى الآن."]}
                groups.append(group); group_by_id[group["id"]] = group
                groups_by_stage.setdefault(stage["id"], []).append(group)
                bump("groups")
                return group
            return sorted(stage_groups, key=lambda g: g["order"])[0]
        label = match.get("stageLabel")
        if label:
            season_stages = [st for st in stages if st["seasonId"] == season["id"]]
            stage = next((st for st in season_stages if norm(st["name"]) == norm(label)), None)
            if stage is None:
                digest = hashlib.sha1(f"{comp_id}|{norm(label)}".encode()).hexdigest()[:8]
                stage = {"id": f"stage-{comp_by_id[comp_id]['slug']}-{digest}",
                         "seasonId": season["id"], "name": label,
                         "type": "placement" if "تحديد" in label else
                                 "knockout" if any(k in label for k in
                                                   ("نهائي", "ثمانية", "إقصائ", "فاصلة")) else "league",
                         "order": 1 + max([st["order"] for st in season_stages], default=0),
                         "scoringRules": SCORING, "tieBreakers": TIE,
                         "linkedStageId": None, "sourcePath": None}
                stages.append(stage); stage_by_id[stage["id"]] = stage; bump("stages")
            stage_groups = groups_by_stage.get(stage["id"], [])
            if not stage_groups:
                group = {"id": f"group-{stage['id'][6:]}-main",
                         "stageId": stage["id"], "name": "المجموعة الرئيسية",
                         "order": 1, "zones": [], "isProvisional": False,
                         "notes": ["جدول محسوب من النتائج المسجلة حتى الآن."]}
                groups.append(group); group_by_id[group["id"]] = group
                groups_by_stage.setdefault(stage["id"], []).append(group)
                bump("groups")
                return group
            return sorted(stage_groups, key=lambda g: g["order"])[0]
        # No stage documented: first group of the current season.
        season_stages = sorted([s for s in stages if s["seasonId"] == season["id"]],
                               key=lambda s: s["order"])
        for stage in season_stages:
            stage_groups = groups_by_stage.get(stage["id"], [])
            if stage_groups:
                return sorted(stage_groups, key=lambda g: g["order"])[0]
        raise RuntimeError(f"no group for competition {comp_id}")

    # --- teams -----------------------------------------------------------
    team_by_id = {t["id"]: t for t in teams}
    team_slugs = {t["slug"] for t in teams}
    # competition-scoped squads created here, keyed (compId, norm name)
    scoped = {}

    def make_team(team_id, slug, name, club_id):
        team = {"id": team_id, "slug": slug, "name": name, "nameEn": None,
                "shortName": None, "clubId": club_id, "country": None,
                "squadLabel": None, "logoUrl": None}
        teams.append(team); team_by_id[team_id] = team; team_slugs.add(slug)
        bump("teams")
        return team

    for item in new["newTeams"]:
        tid = slugify_source(item["sourcePath"])  # t-team-649
        if tid in team_by_id:
            continue
        club_id = None
        if item.get("proposedNewClubSourcePath"):
            club = club_by_source.get(item["proposedNewClubSourcePath"])
            club_id = club["id"] if club else None
        if club_id is None:
            club_id = unique_club(item["name"], item.get("existingClubCandidates", []))
        if club_id is None:
            report["ambiguous"].append(
                f"team {item['name']} ({item['sourcePath']}) club link ambiguous, left unlinked")
        make_team(tid, tid, item["name"], club_id)

    def team_for(match, side, comp_id):
        existing = match.get(f"existing{side.capitalize()}TeamId")
        if existing and existing in team_by_id:
            return existing
        name = match[f"{side}Name"]
        key = (comp_id, norm(name))
        if key in scoped:
            return scoped[key]
        club_id = match.get(f"existing{side.capitalize()}ClubId")
        if not club_id or club_id not in club_by_id:
            club_id = unique_club(name, match.get(f"{side}ClubCandidates", []))
        digest = hashlib.sha1(f"{comp_id}|{norm(name)}".encode()).hexdigest()[:8]
        team_id = f"{comp_by_id[comp_id]['slug']}--squad-{digest}"
        if team_id not in team_by_id:
            make_team(team_id, team_id, name, club_id)
            if club_id is None:
                report["ambiguous"].append(
                    f"squad {name} in {comp_by_id[comp_id]['name']} club link ambiguous, left unlinked")
        scoped[key] = team_id
        return team_id

    # --- matches ---------------------------------------------------------
    match_by_id = {m["id"]: m for m in matches}
    match_sources = {m.get("sourceUrl") for m in matches}
    part_keys = {(p["groupId"], p["teamId"]) for p in parts}

    def add_participation(group_id, team_id):
        if (group_id, team_id) not in part_keys:
            parts.append({"id": f"part-{group_id}-{team_id}",
                          "groupId": group_id, "teamId": team_id})
            part_keys.add((group_id, team_id)); bump("participations")

    for match in new["newMatches"]:
        if match.get("sourceUrl") and match["sourceUrl"] in match_sources:
            continue
        if not match.get("date"):
            report["skipped"].append(
                f"match {match['sourcePath']} has no documented date, not invented")
            continue
        label = match["competitionLabel"]
        comp_id = match.get("existingCompetitionId")
        if not comp_id and label == "الدوري الممتاز سيدات":
            comp_id = premier_women_id
        if not comp_id or comp_id not in comp_by_id:
            report["skipped"].append(f"match {match['sourcePath']} competition unresolved: {label}")
            continue
        group = group_for_match(match, comp_id)
        home = team_for(match, "home", comp_id)
        away = team_for(match, "away", comp_id)
        add_participation(group["id"], home)
        add_participation(group["id"], away)
        starts = match.get("startsAt") or match["date"]
        if "T" not in starts:
            starts = f"{starts}T00:00:00+02:00"
        if match.get("sourcePath"):
            mid = f"match-{slugify_source(match['sourcePath'])}"
        else:
            # Card seen on a team page with no match page of its own:
            # stable id from its documented facts, no invented URL.
            facts = "|".join(str(match.get(k)) for k in
                             ("competitionLabel", "date", "homeName", "awayName"))
            mid = f"match-card-{hashlib.sha1(facts.encode()).hexdigest()[:10]}"
        if mid in match_by_id:
            continue
        venue_id = venue_id_for(match.get("venueName"), match.get("existingVenueId"))
        record = {"id": mid, "groupId": group["id"], "round": None,
                  "homeTeamId": home, "awayTeamId": away,
                  "venueId": venue_id,
                  "venueName": None if venue_id else match.get("venueName"),
                  "startsAt": starts, "status": match["status"],
                  "statusNote": None, "homeScore": match.get("homeScore"),
                  "awayScore": match.get("awayScore"), "quarterScores": None,
                  "period": None, "postponedTo": None, "forfeitedByTeamId": None,
                  "sourceName": SOURCE_NAME, "sourceUrl": match.get("sourceUrl"),
                  "updatedAt": UPDATED_AT}
        matches.append(record); match_by_id[mid] = record
        if match.get("sourceUrl"):
            match_sources.add(match["sourceUrl"])
        bump("matches")

    # --- updated matches ---------------------------------------------------
    # Two source pages claim different scores for the same existing match
    # (match-st-265-m-4981: 61-62 vs 92-61): ambiguous, keep the recorded
    # score and document instead of guessing.
    scores_by_existing = {}
    for match in new["updatedMatches"]:
        scores_by_existing.setdefault(match["existingMatchId"], set()).add(
            (match.get("homeScore"), match.get("awayScore")))
    conflicting = {mid for mid, scores in scores_by_existing.items()
                   if len([s for s in scores if s[0] is not None]) > 1}
    for mid in sorted(conflicting):
        report["ambiguous"].append(
            f"updated match {mid} has conflicting scores in source, recorded score kept")
    for match in new["updatedMatches"]:
        record = match_by_id.get(match["existingMatchId"])
        if not record:
            report["skipped"].append(f"updated match {match['existingMatchId']} not found")
            continue
        changed = False
        changes = match.get("changes") or {}
        if "score" in changes and match["existingMatchId"] not in conflicting and \
                match.get("homeScore") is not None and record["homeScore"] is None:
            record["homeScore"] = match["homeScore"]
            record["awayScore"] = match["awayScore"]; changed = True
        if "status" in changes and record["status"] != match["status"]:
            record["status"] = match["status"]; changed = True
        starts = match.get("startsAt") or match.get("date")
        if starts:
            if "T" not in starts:
                starts = f"{starts}T00:00:00+02:00"
            # Only move the date when the documented change says so.
            if "date" in (match.get("changes") or {}) and record["startsAt"][:10] != starts[:10]:
                record["startsAt"] = starts; changed = True
        if "venueNameAdded" in changes:
            venue_id = venue_id_for(match.get("venueName"), match.get("existingVenueId"))
            if venue_id and record.get("venueId") != venue_id:
                record["venueId"] = venue_id; record["venueName"] = None; changed = True
            elif match.get("venueName") and not record.get("venueId") and \
                    record.get("venueName") != match["venueName"]:
                record["venueName"] = match["venueName"]; changed = True
        if changed:
            record["updatedAt"] = UPDATED_AT
            report["updatedMatches"] += 1

    # --- news --------------------------------------------------------------
    news_slugs = {n["slug"] for n in news}
    cats = {c["slug"]: c["id"] for c in load("news-categories")}

    def category_for(item):
        text = item["title"] + item["excerpt"]
        if "WBLA" in text or "إفريقيا" in text or "كأس العالم" in text:
            return cats.get("international", list(cats.values())[0])
        if re.search(r"تحت ١[468]|تحت ٢٠|تحت 14|تحت 16|تحت 18|تحت 20|ناشئ|شباب|بنات", text):
            return cats.get("youth", list(cats.values())[0])
        return cats.get("results", list(cats.values())[0])

    for item in new["newNews"]:
        if item["slug"] in news_slugs:
            continue
        published = item.get("publishedAt") or "2026-12-25T09:00:00+02:00"  # first seen on homepage 2026-12-25; source page carries no publish date
        if "T" not in published:
            published = f"{published}T09:00:00+02:00"
        news.append({"id": f"news-{item['slug']}", "slug": item["slug"],
                     "title": item["title"],
                     "excerpt": ("دورة التدريب الرياضي للاتحاد العربي لكرة السلة أونلاين مجاناً من 15 إلى 17 يناير 2027."
                                 if item["slug"] == "news-abc-training-course-2027" else item["excerpt"]),
                     "body": None, "categoryId": category_for(item),
                     "competitionId": None, "clubId": None, "teamId": None,
                     "imageUrl": item.get("imageUrl"), "publishedAt": published,
                     "sourceName": SOURCE_NAME, "sourceUrl": item["sourceUrl"]})
        news_slugs.add(item["slug"]); bump("news")

    # --- published standings tables ----------------------------------------
    table_keys = {(t["sourcePath"], t["heading"]) for t in standings}
    header_map = {"لعب": "played", "فوز": "won", "خسارة": "lost",
                  "له": "scored", "عليه": "conceded", "الفارق": "diff",
                  "النقاط": "points", "نقاط": "points"}

    def to_int(value):
        digits = re.sub(r"[^\d\-+]", "", str(value).translate(
            str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")))
        try:
            return int(digits)
        except ValueError:
            return None

    standings_by_key = {(t["sourcePath"], t["heading"]): t for t in standings}
    NEW_STAGE_PAGES = {"/p/st-316.html", "/p/st-320.html", "/p/st-321.html", "/p/st-325.html"}
    for table in new["standingsTablesNewOrUpdated"]:
        key = (table["sourcePath"], table["heading"])
        if key not in table_keys and table["sourcePath"] not in NEW_STAGE_PAGES:
            # Same table already captured under another page/heading in the
            # existing data; appending would duplicate it.
            report.setdefault("standingsSkippedDuplicateScope", 0)
            report["standingsSkippedDuplicateScope"] += 1
            continue
        rows = []
        for row in table["rows"]:
            cells = row["cells"]
            record = {"rank": to_int(cells[0]) if cells else None,
                      "teamName": cells[1] if len(cells) > 1 else "",
                      "teamHref": row.get("teamHref")}
            for idx, head in enumerate(table["header"]):
                field = header_map.get(head.strip())
                if field and idx < len(cells):
                    record[field] = to_int(cells[idx])
            if "played" not in record and "won" in record and "lost" in record:
                record["played"] = (record["won"] or 0) + (record["lost"] or 0)
            rows.append(record)
        if key in standings_by_key:
            existing_table = standings_by_key[key]
            if existing_table["rows"] != rows or existing_table["header"] != table["header"]:
                existing_table["rows"] = rows
                existing_table["header"] = table["header"]
                bump("standingsTablesUpdated")
            continue
        record_table = {
            "competitionSlug": slugify_source(table["sourcePath"]),
            "sourcePath": table["sourcePath"], "heading": table["heading"],
            "header": table["header"], "rows": rows}
        standings.append(record_table)
        standings_by_key[key] = record_table
        table_keys.add(key); bump("standingsTables")

    for name, value in [("clubs", clubs), ("teams", teams), ("competitions", comps),
                        ("seasons", seasons), ("stages", stages), ("groups", groups),
                        ("matches", matches), ("news", news), ("venues", venues),
                        ("participations", parts), ("published-standings", standings)]:
        save(name, value)

    report["totals"] = {"clubs": len(clubs), "teams": len(teams),
                        "competitions": len(comps), "matches": len(matches),
                        "news": len(news), "venues": len(venues),
                        "stages": len(stages), "groups": len(groups),
                        "participations": len(parts),
                        "standingsTables": len(standings)}
    report["ambiguous"] = sorted(set(report["ambiguous"]))
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
