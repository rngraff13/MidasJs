import { midas } from "@midasjs/compiler/vite";
import { defineConfig } from "vitest/config";

// GitHub Pages serves a project site under /<repository>/: the Pages workflow sets
// MIDAS_BASE and MIDAS_SITE_URL. Locally the site is served from /.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

export default defineConfig({
  base: env["MIDAS_BASE"] ?? "/",
  plugins: [midas({ static: { siteUrl: env["MIDAS_SITE_URL"] ?? "https://example.com" } })],
});
