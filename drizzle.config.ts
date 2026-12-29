import { defineConfig } from "drizzle-kit";

// Load .env.local without printing anything from it. DATABASE_URL stays in
// Mahmoud's local env file only — never committed, never logged.
try {
    process.loadEnvFile(".env.local");
} catch {
    // No .env.local yet: `drizzle-kit generate` still works offline.
}

export default defineConfig({
    dialect: "postgresql",
    schema: "./src/db/schema.ts",
    out: "./drizzle",
    dbCredentials: {
        url: process.env.DATABASE_URL ?? "",
    },
});
