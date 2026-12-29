import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
    resolve: {
        // Same "@/..." alias as tsconfig.json
        alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    test: {
        environment: "node",
        include: ["src/**/*.test.ts"],
        // The site defaults to the imported real data; the unit tests assert
        // against the small mock fixtures unless a test opts into imported.
        // DATABASE_URL is blanked so no test can ever reach a real
        // database that happens to be configured in the shell.
        env: { DATA_SOURCE: "mock", DATABASE_URL: "" },
    },
});
