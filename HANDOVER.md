# Egy Basketball: Backend Handover

This document describes everything the backend needs to know to replace the mock data with a
real implementation **without changing any page or component**.

Before relying on the code, run: `npm run check` and `npm run build`.

## 1. Status

### Implemented (frontend, running on mock data)

- Design system: tokens, fonts, right-to-left layout, glass surfaces, light GSAP animations.
- Layout: sticky header, mobile menu, footer (including the "Made with Mahmoud Elsheikh" credit), search button.
- Pages: home, matches, match details (with live refresh), competitions, competition details
  (seasons, standings, matches, teams), teams, team details, players, player profile, coaches,
  coach profile, venues, venue details (map), news, article, search, 404 and error pages.
- Data layer (`src/lib/data`) with typed contract, filters, pagination and Arabic-aware search.
- Mock data (15 JSON files) and a validator.
- SEO: per-page metadata, canonical links, Open Graph and Twitter data, `robots.txt`, `sitemap.xml`,
  structured data (JSON-LD), generated share image.
- Brand images: logo, icons, hero and banner images.
- Tests (Vitest) for the sensitive logic: privacy rules, standings, dates, Arabic search,
  pagination, links, structured data.

### Not implemented (planned or out of scope)

| Item | Owner / note |
| --- | --- |
| Database, row level security, authentication, roles, admin dashboard | Backend |
| Live updates beyond polling (websocket or push) | Backend, optional (section 11) |
| Detailed live statistics (the "Statistics" tab is a "coming soon" placeholder) | Later phase |
| Account icon and login in the header | Added when authentication exists |
| Social media links in the footer | Waiting for the client (`socialLinks` in `src/config/site.ts`) |
| Deployment and production monitoring | Shared (section 14) |

## 2. Stack and commands

Next.js (App Router, Cache Components enabled in `next.config.ts`), React, strict TypeScript,
Tailwind CSS v4, GSAP, Leaflet. The site is Arabic only (`lang="ar"`, `dir="rtl"`).

| Command | Purpose |
| --- | --- |
| `npm run dev` / `build` / `start` | Development, production build, serve the build |
| `npm run typecheck` / `lint` / `format` | Quality tools |
| `npm run test` | Unit tests (Vitest) |
| `npm run validate-data` | Validates the mock JSON files |
| `npm run check` | typecheck + lint + tests + data validation |
| `npm run prepare-images` | Rebuilds optimized images from `design-source/` (originals are not in the repository) |
| `npm run audit-sitemap` | After `build`: audits every sitemap URL locally (zero dead links expected); `-- --http <url> --sample N` also fetches a sample |
| `npm run verify-standings` | Compares published standings (internal reference only, never displayed) with the computed tables |

Review-fix batches 0–8 (2026-12-26, local commits only, not pushed/deployed)
closed the 2026-12-25 review items; per-item status, verification results
(`check`/`build` green, sitemap audit zero dead URLs) and what could not be
verified (mobile/tablet visuals, the live deployment, live browser
interactions) are in `docs/REVIEW_CLOSURE_2026-12-26.md`. Data-cleanup and
standings details: `docs/DATA_CLEANUP_REPORT_2026-12-26.md`,
`docs/STANDINGS_VERIFICATION_2026-12-26.md`. Indexing stays off for the demo
and the dashboard stays local (`localStorage`, no database) until decided
otherwise.

## 3. Source of truth

- `src/types/*.ts`: the contract. Entity types, filters (`filters.ts`) and view types (`views.ts`).
- `src/lib/data/index.ts`: the public data API. Pages import ONLY from `@/lib/data`.
- `src/lib/data/store.ts`: the mock "database". INTERNAL: it is replaced, and pages never import it.
- `src/data/mock/*.json` and its `README.md`: fake fixtures.
- `src/config/site.ts`: site name, public URL, time zone, locale, footer credit, SEO switches.
- `src/lib/routes.ts`: every URL of the site.

If the backend needs a different shape, change the types first, then update this document.

## 4. Conventions

- **IDs:** opaque strings (UUIDs are fine). The UI never parses or builds them. IDs appear in some URLs and
  query strings (see section 12).
- **Slugs:** used in URLs for competitions, teams, venues and news. Unique per entity type.
  Players, coaches and matches are addressed by id (player and coach pages use the PERSON id).
- **Date-times:** ISO 8601 with a UTC offset, for example `2026-11-02T18:30:00+02:00`.
  Egypt uses daylight saving time (since 2023: from the last Friday of April to the last Thursday of October),
  so the offset changes during the year. The UI always displays times in `Africa/Cairo`.
- **Calendar days:** `YYYY-MM-DD`. Day filters (`date`, `from`, `to`) and the meaning of "today"
  are Cairo calendar days, not UTC days.
- **Pagination:** cursor based. Input `{ limit?, cursor? }`, output `{ items, nextCursor }`.
  `limit` defaults to 20 and is capped at 100. `nextCursor` is `null` on the last page.
  The cursor is opaque to the UI.
- **Language:** all user-facing text is Arabic. Digits are Western (0-9).
- **Errors:** "not found" is a `null` return, not an exception. Lists return empty results.

## 5. Entities

`?` means the value may be `null`.

| Entity | Fields |
| --- | --- |
| Governorate | `id`, `slug`, `name` |
| Venue | `id`, `slug`, `name`, `address`, `area?`, `governorateId`, `latitude?`, `longitude?`, `mapUrl?` |
| Competition | `id`, `slug`, `name`, `nameEn?`, `gender`, `scope` (`regional`/`national`/`international`), `ageGroup?` (`{ code, label }`, null = seniors), `governorateId?` (null unless regional), `logoUrl?`, `description?` |
| Season | `id`, `competitionId`, `label` (for example `2026/2027`), `startDate?`, `endDate?`, `isCurrent` |
| Stage | `id`, `seasonId`, `name`, `type` (`league`, `group_stage`, `knockout`, `placement`, `two_legged`, `deciding_match`), `order`, `scoringRules` (`{ winPoints, lossPoints, forfeitPoints, awardedWinPoints, awardedLossPoints }`), `tieBreakers[]`, `linkedStageId?` (linked league pair, symmetric) |
| Group | `id`, `stageId`, `name`, `order`, `zones[]` (`{ kind, fromRank, toRank, label? }`), `isProvisional`, `notes[]` |
| TeamParticipation | `id`, `groupId`, `teamId` |
| Club | `id`, `slug`, `name`, `nameEn?`, `governorateId?`, `city?`, `description?`, `logoUrl?` |
| Team | `id`, `slug`, `name`, `nameEn?`, `shortName?`, `clubId?`, `country?` (foreign teams), `squadLabel?` (A/B/C, senior, U16...), `logoUrl?` |
| Person | `id`, `fullName` (nothing else, see section 7) |
| RosterEntry | `id`, `seasonId`, `teamId`, `personId`, `jerseyNumber?`, `position?`, `isPublic` |
| CoachAssignment | `id`, `seasonId`, `teamId`, `personId`, `role` (`head` or `assistant`) |
| Match | `id`, `groupId`, `round?`, `homeTeamId`, `awayTeamId`, `venueId?`, `startsAt`, `status`, `statusNote?`, `homeScore?`, `awayScore?`, `quarterScores?`, `period?`, `postponedTo?`, `forfeitedByTeamId?`, `sourceName?`, `sourceUrl?`, `updatedAt` |
| NewsCategory | `id`, `slug`, `name` |
| NewsArticle | `id`, `slug`, `title`, `excerpt`, `body?` (plain text), `categoryId`, `competitionId?`, `clubId?`, `teamId?`, `imageUrl?`, `publishedAt`, `sourceName?`, `sourceUrl?` |
| FeaturedMatch / FanPoll | Types only (Phase 3 UI): featured pick per match; poll «مين هيكسب؟» closes when the match starts (`isFanPollOpen`) |

Hierarchy: Competition, then Season, then Stage, then Group, then TeamParticipation, then Match.

Enumerations:
- Match status: `scheduled`, `live`, `finished`, `postponed`, `cancelled`, `forfeit` (20-0, forfeiter gets `forfeitPoints`), `awarded` (by decision), `appeal_pending` (played, excluded from standings until decided).
- Player position: `point_guard`, `shooting_guard`, `small_forward`, `power_forward`, `center`.

`StandingRow` is NOT stored. It is calculated (section 9).

## 6. Rules and invariants

The mock validator (`scripts/validate-mock-data.mjs`) enforces these. The real database should too.

Structure:
- Every foreign key must exist. Slugs and ids are unique.
- `TeamParticipation` is unique per (`groupId`, `teamId`).
- A team can be in only one group per stage.
- At most one season per competition has `isCurrent = true`.
- A venue's `latitude` and `longitude` are both set or both null, within valid ranges.

People:
- `RosterEntry` is unique per (`seasonId`, `teamId`, `personId`).
- `CoachAssignment` is unique per (`seasonId`, `teamId`, `personId`).
- A jersey number (0 to 99) is unique within a team and season.
- A roster or coach entry is only valid if the team has a participation in that season.

Matches:
- `homeTeamId` differs from `awayTeamId`, and both teams participate in the match's group.
- `scheduled`, `postponed`, `cancelled`: scores and `period` are null.
- `live`: both scores are set and `period` is 1 or more (1 to 4 are quarters, 5 and above are overtime).
- `finished`/`forfeit`/`awarded`/`appeal_pending`: both scores set, `period` null, scores different. A forfeit is recorded 20-0 with `forfeitedByTeamId` set.
- A postponed match keeps its original `startsAt`. `statusNote` may explain the reason.
- `updatedAt` changes whenever the match changes, so clients can detect updates.

News:
- `sourceName` and `sourceUrl` are both set (external article) or both null.
- An article needs a `body` or an external source.
- `body` is rendered as plain text (never HTML). Paragraphs are separated by a blank line.

## 7. Privacy (minors)

Many players are under 18. This is a hard requirement:

- `Person` holds ONLY `fullName`. Never store or return birth dates, photos, phone numbers, emails or home addresses
  in anything the site can reach.
- Player photos are never shown. There is no photo field and none should be added.
- `RosterEntry.isPublic = false` means the player must not be exposed anywhere: team rosters, player lists,
  player profiles, search results, match pages, the sitemap. The player's `personId` must not leak through any
  other response either.
- `getPlayerProfile` returns `null` for unknown AND non-public players, so callers cannot tell them apart
  (the site shows the same 404 page and the same metadata for both).
- **Search engines:** player pages (`/players`, `/players/[id]`) are `noindex` and are left out of the sitemap while
  `siteConfig.seo.indexPlayerPages` is `false` (`src/config/site.ts`). Turn it on only after the client approves it.
  Note that public player names still appear on team pages and match pages, which ARE indexed: this is a separate
  decision for the client (section 15).
- **Structured data (JSON-LD)** never describes players or coaches (no `Person`).
- Enforce all of this in the database or API layer (for example with views or row level rules),
  not only in application code. The tests in `src/lib/data/data.test.ts` ("privacy: hidden players") must keep passing
  after any change to the data layer.

## 8. Data functions the UI needs

All functions are `async`. Names and signatures are the contract.
Types such as `MatchView` are defined in `src/types/views.ts` (a base entity plus its joined relations).
The real API may return these joined shapes directly.

### Matches

| Function | Returns | Notes |
| --- | --- | --- |
| `getMatches(filters?, page?)` | `Page<MatchView>` | Sorted by `startsAt` ascending (ties by id). `order: "desc"` reverses. |
| `getMatchById(id)` | `MatchView or null` | Must return the latest score, status and period. |
| `getTodayMatches()` | `MatchView[]` | Matches whose Cairo start day is today, any status, soonest first (up to 100). |
| `getLiveMatches()` | `MatchView[]` | Status `live`. |
| `getUpcomingMatches(limit = 10)` | `MatchView[]` | Status `scheduled`, Cairo day today or later, soonest first. Postponed matches are excluded. |
| `getRecentResults(limit = 10)` | `MatchView[]` | Decided matches (`finished`/`forfeit`/`awarded`), most recent first. |

`MatchView` = `Match` + `homeTeam`, `awayTeam`, `venue?`, `group`, `stage`, `season`, `competition`.

### Competitions and standings

| Function | Returns | Notes |
| --- | --- | --- |
| `getCompetitions(filters?)` | `CompetitionView[]` | Sorted by name. Not paginated. |
| `getCompetitionBySlug(slug)` | `CompetitionView or null` | |
| `getCompetitionDetails(slug, seasonId?)` | `CompetitionDetails or null` | Seasons (newest first), the selected season, and its stages, groups and teams. The selected season is the requested one, else the current one, else the newest. Stages and groups sorted by `order`, teams by name. |
| `getStandings(groupId)` | `StandingView[]` | See section 9. |
| `getLinkedStandings(stageId)` | `LinkedStandingView[]` | Senior + linked-stage points aggregated per club. Empty when the stage is not linked. |
| `getClubs()` / `getClubBySlug(slug)` / `getClubTeams(clubId)` | `ClubView[]` / `ClubView or null` / `TeamView[]` | Club with governorate and every team it fields. |

### Teams, players, coaches

| Function | Returns | Notes |
| --- | --- | --- |
| `getTeams(filters?, page?)` | `Page<TeamView>` | Sorted by name. |
| `getTeamBySlug(slug)` | `TeamView or null` | |
| `getTeamParticipations(teamId)` | `TeamParticipationView[]` | Every competition entry. Current seasons first, then by competition name. |
| `getTeamRoster(teamId, seasonId?)` | `PlayerView[]` | PUBLIC players only. Default season: the team's current one, else its newest. Sorted by jersey number, then name. |
| `getTeamCoaches(teamId, seasonId?)` | `CoachView[]` | Same default season. Head coach first, then by name. |
| `getPlayers(filters?, page?)` | `Page<PlayerView>` | PUBLIC players only. One row per team and season. Sorted by name. |
| `getPlayerProfile(personId)` | `PlayerProfile or null` | Public players only, newest season first. |
| `getCoaches(filters?, page?)` | `Page<CoachView>` | One row per team and season. Sorted by name. |
| `getCoachProfile(personId)` | `CoachProfile or null` | |

### Venues, news, search, sitemap

| Function | Returns | Notes |
| --- | --- | --- |
| `getVenues(filters?, page?)` | `Page<VenueView>` | Sorted by name. `VenueView` includes `governorate`. |
| `getVenueBySlug(slug)` | `VenueView or null` | |
| `getNews(filters?, page?)` | `Page<NewsView>` | Newest first. `NewsView` includes `category`. |
| `getLatestNews(limit = 3)` | `NewsView[]` | |
| `getArticleBySlug(slug)` | `NewsView or null` | |
| `getNewsCategories()` | `NewsCategory[]` | |
| `searchAll(query, limitPerType = 5)` | `SearchResults` | Teams, competitions, players, coaches, venues, matches and news. Queries shorter than 2 normalized characters return empty results. |
| `getSitemapEntries()` | `SitemapEntries` | Slugs and ids of every public page (competitions, teams, venues, coaches, public players, matches, news). Must not read the clock. |

### Filters (`src/types/filters.ts`)

Every filter is optional and filters combine with AND. `query` is free text (section 10).

- `MatchFilters`: `status[]` (any of), `competitionId`, `seasonId`, `groupId`, `teamId` (home or away), `venueId`, `date`, `from`, `to` (inclusive Cairo days), `query`, `order`.
  `query` matches team names, competition name and venue name.
- `CompetitionFilters`: `scope`, `gender`, `ageGroupCode`, `governorateId`, `query` (name, English name, age group label, governorate name).
- `TeamFilters`: `clubId`, `country`, `competitionId`, `seasonId`, `groupId`, `query` (name, English name, short name, club name).
  The three id filters must all be satisfied by the SAME participation.
- `PlayerFilters`: `teamId`, `seasonId`, `position`, `query` (player name, team name).
- `CoachFilters`: `teamId`, `seasonId`, `query` (coach name, team name).
- `VenueFilters`: `governorateId`, `query` (name, address, area, governorate name).
- `NewsFilters`: `categoryId`, `competitionId`, `clubId`, `teamId`, `query` (title, excerpt, body).

### Which page uses what

| Page | Functions |
| --- | --- |
| Home | `getLiveMatches`, `getTodayMatches`, `getCompetitions` + `getCompetitionDetails` (featured competition, section 9 note), `getStandings`, `getLatestNews` |
| Matches | `getMatches`, `getCompetitions`, `getTeams`, `getVenues` |
| Match details | `getMatchById`, `getTeamRoster` (both teams) |
| Competitions | `getCompetitions`, `getCompetitionDetails` |
| Competition details | `getCompetitionDetails`, `getStandings`, `getMatches` |
| Teams / team details | `getTeams`, `getCompetitions` / `getTeamBySlug`, `getTeamParticipations`, `getTeamRoster`, `getTeamCoaches`, `getStandings`, `getMatches` |
| Players / player profile | `getPlayers`, `getTeams` / `getPlayerProfile` |
| Coaches / coach profile | `getCoaches`, `getTeams` / `getCoachProfile` |
| Venues / venue details | `getVenues` / `getVenueBySlug`, `getMatches` |
| News / article | `getNews`, `getNewsCategories` / `getArticleBySlug`, `getLatestNews` |
| Search | `searchAll` |
| Metadata, JSON-LD, sitemap | The same detail functions, plus `getSitemapEntries` |

## 9. Standings

Standings are calculated from counted matches of one group, never stored.

- Every team of the group appears, even with zero games.
- Counted statuses: `finished`, `forfeit`, `awarded`. `appeal_pending` matches are excluded
  (reported per row as `pendingAppeals`) and the group should be marked `isProvisional`.
- Per team: `played`, `won`, `lost`, `forfeits`, `pendingAppeals`, `scored`, `conceded`, `scoreDiff`.
- League points are summed per match from the stage `scoringRules`: win/loss points normally,
  `forfeitPoints` (usually 0) for the forfeiting team, awarded win/loss points for decided matches.
  The UI never hard-codes these values.
- `rank` is 1-based after sorting by the stage `tieBreakers` (league points, head-to-head,
  wins, score difference, scored, name — in the stage's configured order). `zone` comes from
  the group's rank zones. Official rules still must come from the client per competition.
- Linked league: `getLinkedStandings` adds a stage and its `linkedStageId` partner per club.

**Featured competition (home page):** the home page highlights one competition (standings and banner).
Today `getFeaturedCompetition` in `src/components/home/competition-overviews.ts` picks the first competition that has
teams, which is a placeholder. The backend should provide an explicit "featured" flag, and that function should use it.

## 10. Search normalization

Arabic search must be forgiving. Normalize BOTH the stored text and the query before comparing
(see `src/lib/text.ts` for the reference implementation, covered by tests):

- Remove diacritics and tatweel.
- Alef variants become a plain alef, alef maqsura becomes ya, ta marbuta becomes ha, hamza on waw becomes waw,
  hamza on ya becomes ya.
- Arabic-Indic and Persian digits become Western digits.
- Lowercase Latin letters, collapse whitespace, trim.

Matching is "contains". Sorting by name uses Arabic locale rules with numeric awareness,
so "فريق 2" sorts before "فريق 10".

## 11. Live matches

- The match page re-fetches its data every 15 seconds while the match is `live` and the browser tab is visible
  (`src/components/matches/live-refresh.tsx`, using `router.refresh()`). It stops by itself when the status changes.
  The UI treats `status`, `homeScore`, `awayScore`, `period` and `updatedAt` from `getMatchById` as the live state.
- Polling is the baseline. Realtime (websocket or server push) is optional and can replace it later
  without changing the contract.
- Detailed live statistics (per player) are a later phase and are not part of this contract yet.

## 12. URLs and query parameters

Paths are defined in `src/lib/routes.ts`. List pages keep their state in the URL (shareable, works without JavaScript).

| Path | Query parameters |
| --- | --- |
| `/matches` | `tab` (`today`, `upcoming`, `results`), `competition`, `team`, `venue` (ids), `limit` |
| `/competitions` | `gender`, `age` (age group code), `governorate` (id) |
| `/competitions/[slug]` | `season` (season id) |
| `/teams` | `q`, `competition` (id), `limit` |
| `/players` | `q`, `team` (id), `position`, `limit` |
| `/coaches` | `q`, `team` (id), `limit` |
| `/venues` | `q`, `governorate` (id), `limit` |
| `/news` | `category` (slug), `q`, `limit` |
| `/search` | `q` |

Detail pages: `/matches/[id]`, `/competitions/[slug]`, `/teams/[slug]`, `/players/[personId]`,
`/coaches/[personId]`, `/venues/[slug]`, `/news/[slug]`.

Query values come from users: the UI validates them (unknown values are ignored, `limit` is clamped).

## 13. Rendering, caching and Cache Components

- `cacheComponents` is enabled in `next.config.ts`. Anything that reads the clock or other request-time data must be
  inside a `<Suspense>` boundary. Pages therefore render a static shell (title, back link) and stream the data parts.
- `params` and `searchParams` are passed down as promises and read inside the `<Suspense>` boundary.
- The mock layer reads the clock through `getNow()` in `src/lib/time.ts`, which calls `await io()` from `next/cache`.
  The pure Cairo date helpers live in `src/lib/cairo-time.ts` (no Next.js dependency, covered by tests).
- A real backend call that is not cached is request-time work too, so it needs the same `<Suspense>` boundary.
  Stable data (teams, venues, competitions) can use `"use cache"` with a suitable `cacheLife`.
  Live data (matches, standings) must not be cached for long.
- **Request memoization:** the same item is loaded up to three times per request (page metadata, page content and
  structured data). With mock data this costs nothing. With a real backend, memoize per request
  (React `cache()` or the fetch cache) so each item is fetched once.
- **Status code of missing pages:** an unknown id or slug renders the 404 page, but because the content streams in,
  the HTTP status can stay 200. Verify this on the deployed site. If a real 404 status is required, check that the
  item exists before streaming starts. Missing items already get `noindex` metadata.

## 14. SEO, images, maps and deployment

**SEO**
- Set `NEXT_PUBLIC_SITE_URL` in production (see `.env.example`). It drives canonical links, the sitemap and share previews.
- Metadata is built by `buildMetadata` in `src/lib/seo.ts`. Structured data is in `src/lib/structured-data.ts`.
- `src/app/sitemap.ts` uses `getSitemapEntries()`. The backend must provide the real implementation.
- The share image (Open Graph) is generated by code in `src/app/og/route.tsx` from the logo and the Latin wordmark.
- Search result pages are `noindex`. Preview deployments should not be indexed either (not configured yet).

**Images**
- Brand and banner images are static files in `src/assets`, rebuilt from `design-source/` with `npm run prepare-images`.
  The originals are not stored in the repository.
- Remote images (`Team.logoUrl`, `Club.logoUrl`, `Competition.logoUrl`, `NewsArticle.imageUrl`) are rendered with a plain
  `<img>` in `team-logo.tsx`, `news-card.tsx` and `competition-card.tsx`, because where they are hosted is a backend decision.
  Once the host is known, add it to `images.remotePatterns` in `next.config.ts` and switch to `next/image`.
- There are never player photos.
- The logo, hero and banner images were generated with an AI tool. The client should confirm it accepts them (section 15).

**Maps**
- Leaflet with OpenStreetMap tiles (`src/components/venues/venue-map.tsx`), loaded in the browser only.
  Free and keyless, but the public tile servers have a usage policy: review it before launch and consider a tile
  provider that fits the expected traffic.

**Deployment**
- Target: Vercel. Build command `npm run build`. The only environment variable is `NEXT_PUBLIC_SITE_URL`.
- No secrets belong in the frontend. Only `NEXT_PUBLIC_*` variables reach the browser.
- Run Lighthouse (performance, accessibility, SEO) on the production build before launch.

## 15. Open questions for the client

- Official scoring points and tie-break rules per competition.
- Quarter count and length (the UI assumes 4 quarters plus overtime).
- Preferred Arabic basketball terminology: player positions and coach roles (`src/lib/labels.ts`), and one consistent
  word for players ("اللاعبين" in the menu and public pages, "اللاعبات" in some team texts).
- Final confirmation of the public player fields (name, jersey number, position only).
- Whether public player names may be indexed by search engines (`seo.indexPlayerPages`), and whether they should be
  visible on team and match pages at all.
- Real social media links (`socialLinks` in `src/config/site.ts` is empty on purpose).
- News: source, permission and technical access (manual entry is the assumed default).
- Logo files: the logo contains the national eagle emblem, so check whether using it in a private commercial
  logo needs permission, and keep a version without it as a fallback.
- Confirm the client accepts AI-generated brand images (logo, hero and banners).
- The rule for the featured competition on the home page (section 9).
- Which map tile provider to use in production.

## 16. Replacing the mock layer

1. Keep every exported function name and signature in `src/lib/data/*.ts` and keep returning the view types.
   Replace only the function bodies with API or database calls.
2. Delete `src/lib/data/store.ts`, `src/data/mock/` and `scripts/validate-mock-data.mjs` once nothing uses them.
   The fixture-only fields (`dayOffset`, `time`, `publishedDayOffset`, `publishedTime`) disappear with them.
   `getSitemapEntries` currently imports the fixtures directly, so replace it too.
3. Update the tests that import the fixtures (`src/lib/data/data.test.ts`, `src/lib/structured-data.test.ts`):
   they should run against test data, but the privacy tests must stay.
4. Follow section 13 for caching and `<Suspense>`.
5. Secrets: only public environment variables may reach client code. Privileged keys stay on the server.
6. The new implementation must satisfy sections 6, 7 and 9.

## 17. Backend scope

The backend owns: database and migrations, row level security or equivalent, authentication, roles, the admin
dashboard (competitions, seasons, stages, groups, teams, players, coaches, venues, fixtures, live scores, news),
audit fields (who created or changed data), standings calculation, search, image hosting, the featured competition
flag, the sitemap data, and optional realtime updates.

The frontend does not implement any of these.

## 18. Mock data

All files in `src/data/mock` are FAKE. Names are generic ("فريق تجريبي 1").
The set includes deliberate edge cases (a venue without coordinates, a match without a venue,
teams without a club, two non-public players, competitions with no matches).
See `src/data/mock/README.md`.
