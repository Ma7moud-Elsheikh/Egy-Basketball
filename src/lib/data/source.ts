// Which dataset the site reads. One switch for the whole data layer:
//
//   DATA_SOURCE=imported  (default) real data extracted from the client's
//                         public site, in src/data/imported/ (Phase 2).
//   DATA_SOURCE=mock      the small fake fixtures in src/data/mock/, kept
//                         for tests and design work.
//
// The two datasets are never mixed: every collection comes from the same
// source, so a page can never show fake players next to real matches.

export type DataSource = "imported" | "mock";

export function resolveDataSource(value: string | undefined): DataSource {
    if (value === undefined || value === "" || value === "imported") return "imported";
    if (value === "mock") return "mock";
    throw new Error(
        `Unknown DATA_SOURCE "${value}". Use "imported" (default) or "mock".`,
    );
}

export const dataSource: DataSource = resolveDataSource(process.env.DATA_SOURCE);
