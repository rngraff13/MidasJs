#!/usr/bin/env node
// Rebuilds trials of a run from their patches and scores them again on this
// machine, to check the published outcome scores independently of the agent.
//
//   node scripts/rescore.mjs <run>              every trial with a patch
//   node scripts/rescore.mjs <run> midas-2      one trial
//
// Each patch is applied to a fresh copy of your starter. For the scores to be
// comparable, your starters should have the versions the run used: prepare
// them with npm run setup -- --midas <version from the run's REPORT.md>.
import { CHECKS } from "./acceptance.mjs";
import { args, attempt, copyDir, existsSync, findRun, loadConfig, path, readFileSync, readJson, rmSync, trialResults } from "./lib.mjs";
import { scoreProject } from "./score.mjs";

const config = loadConfig();
const options = args();
const runDir = findRun(config, options._[0], { preferPublished: true });
const run = readJson(path.join(runDir, "run.json"));
const only = options._[1];
const trials = trialResults(runDir).filter((r) => !only || `${r.framework}-${r.trial}` === only);
if (!trials.length) {
  console.error(only ? `No trial ${only} in ${run.runId}` : `No trials in ${run.runId}`);
  process.exit(2);
}

// Different starter versions can change the outcome, so say so up front.
for (const framework of new Set(trials.map((r) => r.framework))) {
  const info = path.join(config.startersDir, `${framework}.starter.json`);
  if (!existsSync(info)) {
    console.error(`No ${framework} starter. Run: npm run setup`);
    process.exit(2);
  }
  const mine = readJson(info).installed ?? {};
  const theirs = run.starters?.[framework] ?? {};
  const differ = Object.keys(theirs).filter((name) => mine[name] !== theirs[name]).map((name) => `${name} ${theirs[name]} (yours: ${mine[name] ?? "none"})`);
  if (differ.length) console.log(`Note: the ${framework} starter differs from the run's: ${differ.join(", ")}`);
}

let mismatches = 0;
for (const published of trials) {
  const name = `${published.framework}-${published.trial}`;
  const patch = path.join(runDir, `${name}.patch`);
  if (!existsSync(patch)) {
    console.log(`${name}: no patch (runs made before patches were recorded cannot be rebuilt)`);
    continue;
  }
  const project = path.join(config.workRoot, "rescore", run.runId, name);
  copyDir(path.join(config.startersDir, published.framework), project);
  const applied = await attempt("git", ["-c", "core.autocrlf=false", "apply", "--whitespace=nowarn", patch], project);
  if (!applied.ok) {
    console.log(`${name}: the patch does not apply to your starter:\n${applied.output}`);
    mismatches++;
    continue;
  }
  if (readFileSync(patch, "utf8").includes("+++ b/package.json")) {
    // The agent changed dependencies; install them as it did.
    const install = await attempt("npm", ["install", "--no-audit", "--no-fund"], project);
    if (!install.ok) console.log(`${name}: npm install failed:\n${install.output.slice(-2000)}`);
  }
  const result = await scoreProject(project, null, config);
  const same = result.build.ok === published.build.ok && result.test.ok === published.test.ok && result.acceptancePassed === published.acceptancePassed;
  if (!same) mismatches++;
  const show = (r) => `build ${r.build.ok ? "ok" : "fail"}, tests ${r.test.ok ? "ok" : "fail"}, acceptance ${r.acceptancePassed}/${CHECKS.length}`;
  console.log(`${same ? "same" : "DIFFERENT"}  ${name}: ${show(result)}${same ? "" : `; published: ${show(published)}`}`);
  if (!same) {
    const before = new Map(published.acceptance.map((check) => [check.name, check.ok]));
    for (const check of result.acceptance) if (before.get(check.name) !== check.ok) console.log(`    ${check.name}: now ${check.ok ? "passes" : `fails (${check.error})`}`);
  }
  rmSync(project, { recursive: true, force: true });
}
console.log(mismatches ? `\n${mismatches} trial(s) scored differently here.` : "\nEvery trial scored the same as published.");
process.exit(mismatches ? 1 : 0);
