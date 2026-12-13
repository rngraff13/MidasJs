// Bundles the extension client and the language server (with the compiler and
// TypeScript) into dist/, and copies the midas.config.json schema.
import { build } from "esbuild";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
const common = { bundle: true, platform: "node", format: "cjs", target: "node20", sourcemap: true, logLevel: "warning" };
await build({ ...common, entryPoints: ["src/extension.ts"], outfile: "dist/extension.cjs", external: ["vscode"] });
await build({ ...common, entryPoints: ["src/server.ts"], outfile: "dist/server.cjs" });
mkdirSync("schema", { recursive: true });
copyFileSync("../cli/schema/config.schema.json", "schema/config.schema.json");
