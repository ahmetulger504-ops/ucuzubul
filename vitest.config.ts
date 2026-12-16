import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@ucuzubul/core/product-feed": path.resolve(
        import.meta.dirname,
        "packages/core/src/providers/product-feed.ts",
      ),
      "@ucuzubul/core/external-analysis": path.resolve(
        import.meta.dirname,
        "packages/core/src/external-analysis.ts",
      ),
      "@ucuzubul/core": path.resolve(import.meta.dirname, "packages/core/src/index.ts"),
      "@ucuzubul/mcp": path.resolve(import.meta.dirname, "packages/mcp/src/index.ts"),
      "@ucuzubul/api": path.resolve(import.meta.dirname, "packages/api/src/index.ts"),
      "@ucuzubul/sdk": path.resolve(import.meta.dirname, "packages/sdk-ts/src/index.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 15000,
  },
});
