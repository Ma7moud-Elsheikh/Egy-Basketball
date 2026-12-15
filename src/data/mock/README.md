# Mock data (fixtures)

Everything in this folder is FAKE data used to build and test the frontend
before the real backend exists. Nothing here describes real teams, players or results.

## Rules

- Names are intentionally generic ("فريق تجريبي 1", "لاعبة تجريبية 1").
- Each file matches the types in `src/types`. Keep them in sync.
- IDs are readable strings for convenience. Real IDs will be opaque (for example UUIDs).
- JSON cannot hold comments, so all notes live in this README.

## Fixture-only fields (not part of the real contract)

Dates are relative to "today" so that lists like "today's matches" never go stale.
The data layer converts them to real ISO date-times in the Africa/Cairo time zone.

- `matches.json`: `dayOffset` (whole days from today, negative = past) and `time` ("HH:mm", Cairo time).
  The data layer also fills `startsAt` and `updatedAt`.
- `news.json`: `publishedDayOffset` and `publishedTime`, converted to `publishedAt`.

Match statuses are written by hand and are NOT derived from the clock.
For example the live match is always "live", even if its fixture time has not arrived.

## Placeholders that must come from the client

- Scoring rules (`stages.json`): 2 points for a win and 1 for a loss are placeholders.
- Venue coordinates (`venues.json`) are arbitrary points in Cairo, not real courts.
- News source URLs use `example.com`, a reserved domain that never resolves to a real site.

## Intentional edge cases

- `venue-4` has no coordinates and no map link.
- `match-12` has no venue.
- `team-7` and `team-8` have no club.
- `roster-06` and `roster-23` have `isPublic: false` and must never be shown.
- `comp-u16`, `comp-boys-u18` and `season-main-prev` have no stages, groups or matches (empty states).

## Privacy

Player records hold only a name, a jersey number and a position.
Never add photos, birth dates or contact details, because many players are minors.
