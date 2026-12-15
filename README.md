# Egy Basketball

Everything basketball in Egypt, in one place: tournaments, match schedules and results,
live scores, venues with maps, teams, players and coaches.

The site is **Arabic only** (right to left). It starts with the Cairo U18 Girls season 2026/2027,
and the data model is built to grow to other age groups, genders, competitions, seasons and governorates.

> **Status:** this repository is the **frontend**. It runs on **fake mock data** (JSON files).
> The backend (database, authentication, admin dashboard) is built separately.
> Read [HANDOVER.md](./HANDOVER.md) before connecting a backend.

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

Open http://localhost:3000. No environment variables are needed for development
(see "Environment variables" below for production).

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
  data/mock/    Fake JSON data (see its README.md)
  lib/          Data layer (lib/data), SEO, structured data, dates, Arabic search,
                formatting, labels, contact, URL helpers
  types/        The data contract (entities, filters, view types)
scripts/        validate-mock-data.mjs, prepare-images.mjs
```

Pages: home, matches, match details, competitions, competition details, teams, team details,
players, player profile, coaches, coach profile, venues, venue details, news, article, search,
about, contact, FAQ, privacy policy, terms, 404 and error pages.

## Documentation

- [HANDOVER.md](./HANDOVER.md): the contract, rules, privacy requirements, how to replace the
  mock data, deployment, and open questions for the client.
- [src/data/mock/README.md](./src/data/mock/README.md): how the mock data works.

## Environment variables

| Name | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Public URL of the site (no trailing slash). Used for canonical links, the sitemap and share previews. On Vercel it can be left empty. |
| `NEXT_PUBLIC_ALLOW_INDEXING` | `true` lets search engines index the site. Anything else (the default) blocks all crawlers and adds `noindex` to every page. Turn it on only at the real launch. |

Never put secrets in `NEXT_PUBLIC_*` variables: they are sent to the browser.

## Notes for developers

- All code comments are written in English. User-facing text is Arabic.
- Use logical CSS properties (`start`, `end`, `ps-`, `me-`) instead of left and right, because the layout is right to left.
- A `.grid` without explicit columns gets one shrinkable column (a base rule in `src/app/globals.css`),
  so long text can never push a layout wider than a phone screen.
- Pages import data only from `@/lib/data`, never from the mock files.
