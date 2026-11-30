/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config";

// getViteConfig compiles .astro files, so components render in tests with the Astro Container API.
export default getViteConfig({
  test: {
    include: ["tests/unit/**/*.test.ts", "src/**/*.test.ts"],
    environment: "node",
  },
});
