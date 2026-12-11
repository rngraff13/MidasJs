#!/usr/bin/env node
// Creates one starter project per framework, with dependencies installed, so
// every trial starts from the same state and installs are not part of the run.
//
//   node scripts/prepare.mjs                  all frameworks in bench.config.json
//   node scripts/prepare.mjs --framework react
//
// Each starter is the framework's standard new-project template plus:
//   - public/api/issues.json (the seed data) and SPEC.md
//   - for React, which has no router or test runner in its template: react-router,
//     vitest, and jsdom, with "test": "vitest run" (Midas and Angular include both)
//   - a git commit, so the agent's changes can be measured
import { args, benchDir, copyDir, existsSync, loadConfig, mkdirSync, path, readFileSync, readJson, repoRoot, rmSync, run, writeFileSync, writeJson } from "./lib.mjs";

const config = loadConfig();
const options = args();
const frameworks = options.framework ? [options.framework] : config.frameworks;
const v = config.versions;
mkdirSync(config.startersDir, { recursive: true });

const STARTERS = {
  midas(target) {
    // The packages are not on npm yet: install them from tarballs packed from
    // this repository, as a user would get them from the registry.
    const tarballs = path.join(config.startersDir, "_tarballs");
    rmSync(tarballs, { recursive: true, force: true });
    mkdirSync(tarballs, { recursive: true });
    run("npm", ["run", "build"], repoRoot);
    run("npm", ["pack", ...["core", "compiler", "cli", "create-midas"].flatMap((name) => ["-w", `packages/${name}`]), "--pack-destination", tarballs], repoRoot);
    const version = readJson(path.join(repoRoot, "packages/core/package.json")).version;
    const tarball = (name) => `file:${path.join(tarballs, `midasjs-${name}-${version}.tgz`).split(path.sep).join("/")}`;
    run("node", [path.join(repoRoot, "packages/create-midas/dist/bin.js"), "issue-tracker", "--dir", path.basename(target)], path.dirname(target));
    const manifest = readJson(path.join(target, "package.json"));
    const local = { "@midasjs/core": tarball("core"), "@midasjs/compiler": tarball("compiler"), "@midasjs/cli": tarball("cli") };
    manifest.dependencies["@midasjs/core"] = local["@midasjs/core"];
    manifest.devDependencies["@midasjs/compiler"] = local["@midasjs/compiler"];
    manifest.devDependencies["@midasjs/cli"] = local["@midasjs/cli"];
    manifest.overrides = local;
    writeJson(path.join(target, "package.json"), manifest);
    run("npm", ["install", "--no-audit", "--no-fund"], target);
  },

  react(target) {
    run("npm", ["create", `vite@${v.createVite}`, path.basename(target), "--", "--template", "react-ts", "--no-interactive"], path.dirname(target));
    run("npm", ["install", "--no-audit", "--no-fund"], target);
    run("npm", ["install", "--no-audit", "--no-fund", `react-router@${v.reactRouter}`], target);
    run("npm", ["install", "--no-audit", "--no-fund", "--save-dev", `vitest@${v.vitest}`, `jsdom@${v.jsdom}`], target);
    const manifest = readJson(path.join(target, "package.json"));
    manifest.scripts.test = "vitest run";
    writeJson(path.join(target, "package.json"), manifest);
  },

  angular(target) {
    const flags = ["--routing", "--style=css", "--ssr=false", "--skip-git", "--defaults"];
    if (config.angularAiConfig) {
      // Angular's own agent instructions, the counterpart of Midas's AGENTS.md.
      flags.push(`--ai-config=${config.angularAiConfig}`);
    }
    run("npx", ["-y", `@angular/cli@${v.angularCli}`, "new", "issue-tracker", `--directory=${path.basename(target)}`, ...flags], path.dirname(target));
  },
};

for (const framework of frameworks) {
  const target = path.join(config.startersDir, framework);
  console.log(`\n=== ${framework} starter: ${target}`);
  rmSync(target, { recursive: true, force: true });
  STARTERS[framework](target);

  mkdirSync(path.join(target, "public/api"), { recursive: true });
  writeFileSync(path.join(target, "public/api/issues.json"), readFileSync(path.join(benchDir, "spec/issues.json")));
  writeFileSync(path.join(target, "SPEC.md"), readFileSync(path.join(benchDir, "spec/SPEC.md")));
  const ignore = path.join(target, ".gitignore");
  const ignored = existsSync(ignore) ? readFileSync(ignore, "utf8") : "";
  const missing = ["node_modules", "dist", ".angular", ".midas"].filter((entry) => !ignored.split(/\r?\n/).some((line) => line.replace(/^\/|\/$/g, "") === entry));
  if (missing.length) {
    writeFileSync(ignore, `${ignored.trimEnd()}\n${missing.join("\n")}\n`.trimStart());
  }
  const git = ["-c", "user.name=bench", "-c", "user.email=bench@example.invalid", "-c", "core.autocrlf=false"];
  run("git", ["init", "-q"], target);
  run("git", ["-c", "core.autocrlf=false", "add", "-A"], target);
  run("git", [...git, "commit", "-q", "-m", "starter"], target);
  writeJson(path.join(config.startersDir, `${framework}.json`), { framework, preparedAt: new Date().toISOString(), versions: v });
}
console.log(`\nStarters are in ${config.startersDir}`);
