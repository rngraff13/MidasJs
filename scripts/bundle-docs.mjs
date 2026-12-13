#!/usr/bin/env node
// Copies the documentation site's guide and reference pages into
// packages/cli/docs, so the published @midasjs/cli can serve them through
// `mds docs`. Runs as the package's prepack script; postpack removes the copy
// (in the repository, mds reads site/content directly).
//
//   node scripts/bundle-docs.mjs           copy
//   node scripts/bundle-docs.mjs --clean   remove the copy
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "packages/cli/docs");
rmSync(target, { recursive: true, force: true });
if (!process.argv.includes("--clean")) {
  let count = 0;
  for (const kind of ["guide", "reference"]) {
    const source = path.join(root, "site/content", kind);
    mkdirSync(path.join(target, kind), { recursive: true });
    for (const file of readdirSync(source).filter((name) => name.endsWith(".md"))) {
      cpSync(path.join(source, file), path.join(target, kind, file));
      count++;
    }
  }
  console.log(`bundled ${count} documentation pages into packages/cli/docs`);
}
