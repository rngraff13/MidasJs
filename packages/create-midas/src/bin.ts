#!/usr/bin/env node
// `npm create midas@next my-app -- --template site` runs this with ["my-app", "--template", "site"].
import { readFileSync } from "node:fs";
import { runCli } from "@midasjs/cli";

const args = process.argv.slice(2);
const write = (text: string) => process.stdout.write(text);

const help = args[0] === "--help" || args[0] === "-h";

if (args[0] === "--version" || args[0] === "-v") {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  write(`create-midas ${manifest.version}\n`);
} else if (args.length === 0 || args[0]!.startsWith("-")) {
  write(
    [
      "Create a Midas.js project.",
      "",
      "  npm create midas@next <name>",
      "  npm create midas@next <name> -- --template site",
      "",
      "Templates:",
      "  app   A single-page application (default).",
      "  site  Static, SEO-friendly pages rendered at build time.",
      "",
      "Options: --template <app|site>, --minimal, --dir <directory>, --dry-run",
      "",
    ].join("\n"),
  );
  process.exitCode = help ? 0 : 2;
} else {
  process.exitCode = runCli(["project", "create", ...args], { cwd: process.cwd(), write });
}
