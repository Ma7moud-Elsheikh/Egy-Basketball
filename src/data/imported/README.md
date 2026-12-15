# Imported data — Phase 2, batches 1–2

Real data extracted from the client's public site (egybasketball.com) into
the Phase-1 model. This does **not** replace `src/data/mock/` yet and is not
wired into the UI.

Regenerate (polite, cached; `--refresh` bypasses the local cache):

```bash
node scripts/migration/inventory.mjs
node scripts/migration/extract-batch1.mjs
node scripts/migration/extract-stages.mjs
node scripts/migration/verify.mjs
```

Batch 2 (`extract-stages.mjs`) adds the 260 extractable Arabic stage
pages (st-*.html; 2 more return 404) merged on top of batch 1,
idempotently. Files: competitions/seasons/stages/groups/teams/clubs/
governorates/participations/matches/news in model shape;
`stage-extracts.json` is the per-stage extraction log;
`published-standings.json` and
`aggregate-extracts.json` keep the client's tables verbatim for numeric
verification; `inventory.json` is the sitemap census; `meta.json` records
counts and every assumption; `source-refs.json` keeps alternate source
slugs per team.

Reports live in `docs/migration/` (INVENTORY, DISCREPANCIES,
COMPLETION_PLAN). No player data and no full news texts are imported.
