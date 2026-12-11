import { midas } from "@midasjs/compiler/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [midas()],
});
