import { midas } from "@midasjs/compiler/vite";
import { defineConfig } from "vite";

export default defineConfig({
  // Static routes are rendered to HTML on `vite build`; `vite dev` runs everything as an SPA.
  plugins: [midas({ static: { siteUrl: "https://example.com" } })],
});
