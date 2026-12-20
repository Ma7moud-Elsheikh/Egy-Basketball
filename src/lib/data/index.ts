// Public API of the data layer. Pages and components import ONLY from "@/lib/data".
// Today these read the imported real data (or the mock with DATA_SOURCE=mock);
// a real backend replaces their bodies later.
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
