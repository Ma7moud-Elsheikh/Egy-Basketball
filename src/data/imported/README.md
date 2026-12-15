# Imported data — Phase 2, batches 1–3 + news

Real data extracted from the client's public site (egybasketball.com) into
the Phase-1 model. This is now the site's **default data source**
(`DATA_SOURCE=imported`, the default; `DATA_SOURCE=mock` switches back to the
fake fixtures in `src/data/mock/` for tests/design). The adapter in
`src/lib/data/adapter.ts` maps it to the UI contract without modifying these
files: duplicated team slugs fall back to team ids, SEO wording is trimmed
from competition names, extractor notes become visitor-facing provisional
table notes, midnight starts are flagged date-only, venue names stay display
text (no venue records), and news images stay references only (not
re-hosted or hot-linked; articles link to the original). Players, coaches
and venues were not imported, so those sections hide in imported mode.

Regenerate (polite, cached; `--refresh` bypasses the local cache):

```bash
node scripts/migration/inventory.mjs
node scripts/migration/extract-batch1.mjs
node scripts/migration/extract-stages.mjs
node scripts/migration/extract-batch3.mjs
node scripts/migration/extract-news.mjs
node scripts/migration/verify.mjs
```

Batch 2 (`extract-stages.mjs`) adds the 260 extractable Arabic stage
pages (st-*.html; 2 more return 404) merged on top of batch 1,
idempotently. Batch 3 (`extract-batch3.mjs`) completes senior matches
from the results page, senior team pages, unreferenced match pages and
category/zone pages (c-u*/s-*), and extracts all 424 Arabic club pages
(identity candidates in `club-extracts.json`, never auto-merged).
Senior detailed results only exist for recent rounds on the client
site; the remaining senior gap is documented, not back-filled. Files: competitions/seasons/stages/groups/teams/clubs/
governorates/participations/matches/news in model shape;
`stage-extracts.json` is the per-stage extraction log;
`published-standings.json` and
`aggregate-extracts.json` keep the client's tables verbatim for numeric
verification; `inventory.json` is the sitemap census; `meta.json` records
counts and every assumption; `source-refs.json` keeps alternate source
slugs per team.

Reports live in `docs/migration/` (INVENTORY, DISCREPANCIES,
COMPLETION_PLAN). News batch (`extract-news.mjs`) imports all 171 Arabic news items as
title/excerpt/date/derived-category/image-reference/link only, linked to
competition/club/team on explicit evidence only (`news-extracts.json`
logs evidence and unlinked items). No player data and no full news
texts are imported.
