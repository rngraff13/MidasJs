#!/usr/bin/env node
// Creates one starter project per framework, with dependencies installed, so
// every trial starts from the same state and installs are not part of the run.
//
//   node scripts/prepare.mjs                  all frameworks in bench.config.json
//   node scripts/prepare.mjs --framework react
//   node scripts/prepare.mjs --midas 1.0.0-rc.1   pin Midas (default: versions.midas)
//
// Each starter is the framework's standard new-project template plus:
//   - public/api/issues.json (the seed data) and SPEC.md
//   - for Midas, the published packages (`npm create midas@<versions.midas>`)
//   - for React, which has no router or test runner in its template: react-router,
//     vitest, and jsdom, with "test": "vitest run" (Midas and Angular include both)
//   - a git commit, so the agent's changes can be measured
import { args, benchDir, existsSync, loadConfig, mkdirSync, path, readFileSync, readJson, rmSync, run, writeFileSync, writeJson } from "./lib.mjs";

const config = loadConfig();
const options = args();
const frameworks = options.framework ? String(options.framework).split(",") : config.frameworks;
const v = { ...config.versions, ...(options.midas ? { midas: String(options.midas) } : {}) };
mkdirSync(config.startersDir, { recursive: true });

const STARTERS = {
  midas(target) {
    // The published packages, exactly as a user gets them: npm create midas.
    run("npm", ["create", "-y", `midas@${v.midas}`, "issue-tracker", "--", "--dir", path.basename(target)], path.dirname(target));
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
  // Older versions of this script wrote <framework>.json here, which the Angular
  // CLI mistakes for a workspace's angular.json.
  rmSync(path.join(config.startersDir, `${framework}.json`), { force: true });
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
  // The versions npm actually resolved, since config versions are ranges or tags.
  const lock = readJson(path.join(target, "package-lock.json"));
  const installed = Object.fromEntries(
    ["@midasjs/core", "@midasjs/compiler", "@midasjs/cli", "react", "react-router", "@angular/core", "vite", "vitest", "typescript"]
      .map((name) => [name, lock.packages?.[`node_modules/${name}`]?.version])
      .filter(([, version]) => version),
  );
  writeJson(path.join(config.startersDir, `${framework}.starter.json`), { framework, preparedAt: new Date().toISOString(), versions: v, installed });
}
console.log(`\nStarters are in ${config.startersDir}`);
