# Egy Basketball

Everything basketball in Egypt, in one place: tournaments, match schedules and results,
live scores, venues with maps, teams, players and coaches.

The site is **Arabic only** (right to left) and covers Egyptian basketball across
competitions, age groups, genders and governorates.

> **Status:** local demo. By default the site reads the **real data imported from the
> client's public site** (`src/data/imported/`: 146 competitions, 1,783 teams,
> 5,293 matches, 171 news items). The small fake fixtures in `src/data/mock/` stay
> available with `DATA_SOURCE=mock` (the unit tests use them). The two datasets are
> never mixed. Players, coaches and venue records were not imported, so those
> sections hide in imported mode instead of showing mock data. Indexing stays off
> and nothing is deployed yet. The backend (database, authentication, admin
> dashboard) is a later phase. Read [HANDOVER.md](./HANDOVER.md) before connecting it.

## Phase 3 persuasion features (local demo)

Built on the imported real data: club pages (`/clubs`, `/clubs/[slug]`) aggregating
every squad, upcoming matches, results and linked news; a match centre filtered by
competition, age group, gender, scope and status; rich standings with last-five form
and streaks; following teams/clubs without an account (`/following`, stored in
localStorage only); instant grouped search (clubs, teams, competitions, news);
share-as-image cards (result, upcoming, today's matches, standings leader) generated
in the browser as branded PNGs for the visitor's own WhatsApp/social sharing; derived
team statistics and head-to-head from recorded results; and a «مين هيكسب؟» fan poll
on the featured upcoming match. The poll is a **local demo**: one unchangeable vote
per device in localStorage, closing at match start, with clearly labelled demo
percentages until the Phase 4 backend/dashboard exists. The client's WhatsApp
channel is not linked (`whatsappChannelUrl` stays null) until he accepts the project.

## Tech stack

- Next.js (App Router, Cache Components enabled), React, strict TypeScript
- Tailwind CSS v4
- GSAP for light animations
- Leaflet with OpenStreetMap for maps
- Vitest for tests

## Getting started

Requirements: a recent Node.js (development used v24) and npm.

```text
npm install
npm run dev
```

Open http://localhost:3000. No environment variables are needed: the imported real
data is the default. For the fake fixtures instead, run `DATA_SOURCE=mock npm run dev`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run test` | Unit tests (Vitest). `npm run test:watch` keeps them running |
| `npm run validate-data` | Validates the mock JSON files in `src/data/mock` |
| `npm run check` | typecheck, lint, tests and data validation in one command |
| `npm run format` | Prettier |
| `npm run prepare-images` | Rebuilds optimized images from the originals in `design-source/` (originals are not stored in the repository) |

Run `npm run check` and `npm run build` before every delivery.

## Project structure

```text
src/
  app/          Routes (pages), layout, robots, sitemap, share image (og), icons
  assets/       Logo and banner images (imported statically)
  components/   UI by area: layout, home, matches, competitions, teams, players,
                coaches, venues, news, search, faq, legal, seo, standings, motion, ui
  config/       site.ts (name, URL, contact, SEO switches), navigation.ts
  content/      Text content kept outside components (the FAQ)
  data/imported/ Real data extracted from the client's site (see its README.md)
  data/mock/    Fake JSON fixtures, used by tests and DATA_SOURCE=mock
  lib/          Data layer (lib/data), SEO, structured data, dates, Arabic search,
                formatting, labels, contact, URL helpers
  types/        The data contract (entities, filters, view types)
scripts/        validate-mock-data.mjs, prepare-images.mjs, migration/ (extractor)
```

Pages: home, matches, match details, competitions, competition details, teams, team details,
players, player profile, coaches, coach profile, venues, venue details, news, article, search,
about, contact, FAQ, privacy policy, terms, 404 and error pages.

## Documentation

- [HANDOVER.md](./HANDOVER.md): the contract, rules, privacy requirements, data sources,
  generation strategy, deployment, and open questions for the client.
- [src/data/imported/README.md](./src/data/imported/README.md): the imported real data.
- [src/data/mock/README.md](./src/data/mock/README.md): how the mock fixtures work.
- [docs/migration/](./docs/migration/): inventory, discrepancies and completion plan.

## Environment variables

| Name | Purpose |
| --- | --- |
| `DATA_SOURCE` | `imported` (default) reads the real extracted data in `src/data/imported/`; `mock` reads the fake fixtures in `src/data/mock/`. Server-only; restart after changing it. |
| `NEXT_PUBLIC_SITE_URL` | Public URL of the site (no trailing slash). Used for canonical links, the sitemap and share previews. On Vercel it can be left empty. |
| `NEXT_PUBLIC_ALLOW_INDEXING` | `true` lets search engines index the site. Anything else (the default) blocks all crawlers and adds `noindex` to every page. Turn it on only at the real launch. |

Never put secrets in `NEXT_PUBLIC_*` variables: they are sent to the browser.

## Notes for developers

- All code comments are written in English. User-facing text is Arabic.
- Use logical CSS properties (`start`, `end`, `ps-`, `me-`) instead of left and right, because the layout is right to left.
- A `.grid` without explicit columns gets one shrinkable column (a base rule in `src/app/globals.css`),
  so long text can never push a layout wider than a phone screen.
- Pages import data only from `@/lib/data`, never from the data files directly.
- Generation at imported volume: competition pages (146) and the latest 30 news
  articles are prerendered; team (1,783) and match (5,293) pages render on demand.
  Long lists paginate by page, never render thousands of cards.
