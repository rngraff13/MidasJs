#!/usr/bin/env node
// Checks the harness itself, without an agent: the hand-written reference app
// (reference/react) must pass every acceptance check, and the untouched React
// starter must pass none, and every other starter must build. Run it after changing the spec, the checks, or a
// framework version, and before trusting a run.
//
//   node scripts/selfcheck.mjs
import { readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { CHECKS } from "./acceptance.mjs";
import { attempt, benchDir, copyDir, existsSync, loadConfig, path, readFileSync, rmSync, UsageError, writeFileSync } from "./lib.mjs";
import { scoreProject } from "./score.mjs";

export async function selfcheck(config = loadConfig()) {
  const starter = path.join(config.startersDir, "react");
  if (!existsSync(starter)) {
    throw new UsageError("No React starter. Run: npm run prepare-starters -- --framework react");
  }
  const root = path.join(config.workRoot, "selfcheck");
  const failures = [];

  console.log("Scoring the reference implementation (should pass everything)...");
  const reference = path.join(root, "reference");
  copyDir(starter, reference);
  const source = path.join(benchDir, "reference/react");
  for (const file of readdirSync(source).filter((name) => name !== "README.md")) {
    writeFileSync(path.join(reference, "src", file), readFileSync(path.join(source, file)));
  }
  rmSync(path.join(reference, "src/App.css"), { force: true });
  const good = await scoreProject(reference, null, config);
  console.log(`  build ${good.build.ok ? "ok" : "FAILED"}, tests ${good.test.ok ? "ok" : "FAILED"}, acceptance ${good.acceptancePassed}/${CHECKS.length}`);
  for (const check of good.acceptance.filter((c) => !c.ok)) console.log(`  FAIL ${check.name}: ${check.error}`);
  if (!good.build.ok) failures.push(`reference app does not build:\n${good.build.output}`);
  if (!good.test.ok) failures.push(`reference app tests fail:\n${good.test.output}`);
  if (good.acceptancePassed !== CHECKS.length) failures.push(`reference app passes ${good.acceptancePassed}/${CHECKS.length} acceptance checks`);

  console.log("Scoring the untouched React starter (should pass nothing)...");
  const untouched = path.join(root, "untouched");
  copyDir(starter, untouched);
  const empty = await scoreProject(untouched, null, config);
  console.log(`  acceptance ${empty.acceptancePassed}/${CHECKS.length}`);
  if (!empty.build.ok) failures.push("the untouched starter does not build, so the check proves nothing");
  if (empty.acceptancePassed !== 0) failures.push(`the untouched starter passes ${empty.acceptancePassed} acceptance checks`);

  // Every other starter must at least build as created, or its trials measure a broken setup.
  for (const framework of config.frameworks.filter((name) => name !== "react")) {
    const from = path.join(config.startersDir, framework);
    if (!existsSync(from)) continue;
    console.log(`Building the untouched ${framework} starter...`);
    const copy = path.join(root, framework);
    copyDir(from, copy);
    const build = await attempt("npm", ["run", "build"], copy);
    console.log(`  build ${build.ok ? "ok" : "FAILED"}`);
    if (!build.ok) failures.push(`the ${framework} starter does not build:\n${build.output.slice(-3000)}`);
  }

  rmSync(root, { recursive: true, force: true });
  return failures;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const failures = await selfcheck();
  for (const failure of failures) console.log(`\nFAIL ${failure}`);
  console.log(failures.length ? "\nThe harness is not working on this machine." : "\nThe harness works: the reference app passes every check, the empty starter passes none, and every starter builds.");
  process.exit(failures.length ? 1 : 0);
}
