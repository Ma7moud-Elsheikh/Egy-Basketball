// Public API of the data layer. Pages and components import ONLY from "@/lib/data".
// These read Neon Postgres when DATABASE_URL is configured, and fall
// back to the imported real data when it is not or the database fails
// (the mock with DATA_SOURCE=mock); see store.ts and db-source.ts.
// Every function is async and returns the view types from "@/types".

export * from "./matches";
export * from "./competitions";
export * from "./teams";
export * from "./venues";
export * from "./news";
export * from "./search";
export * from "./zones";
export * from "./sitemap";
export * from "./featured";
export * from "./stats";
export { getDataAvailability, type DataAvailability } from "./store";
export { getAdminSeed } from "./admin-seed";
