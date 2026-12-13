import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { midas } from "./packages/compiler/src/vite.js";

const coreSource = (file: string) => fileURLToPath(new URL(`./packages/core/src/${file}`, import.meta.url));

export default defineConfig({
  plugins: [midas()],
  resolve: {
    alias: [
      { find: /^@midasjs\/core\/internal$/, replacement: coreSource("internal.ts") },
      { find: /^@midasjs\/core\/routing$/, replacement: coreSource("routing.ts") },
      { find: /^@midasjs\/core\/testing$/, replacement: coreSource("testing.ts") },
      { find: /^@midasjs\/core$/, replacement: coreSource("index.ts") },
      {
        find: /^@midasjs\/compiler$/,
        replacement: fileURLToPath(new URL("./packages/compiler/src/index.ts", import.meta.url)),
      },
    ],
  },
  test: {
    include: ["packages/*/test/**/*.spec.ts", "examples/*/src/**/*.spec.ts", "site/src/**/*.spec.ts"],
  },
});
