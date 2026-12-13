#!/usr/bin/env node
// Gets a machine ready to run the benchmark, in one step:
//   1. checks the prerequisites (Node.js, git, Chrome, the agent CLI)
//   2. creates the starter projects that are missing or were made with other versions
//   3. checks the harness against the reference app
//
//   node scripts/setup.mjs
//   node scripts/setup.mjs --midas 1.0.0-rc.1   pin the Midas release (e.g. to match a published run)
//   node scripts/setup.mjs --fresh              re-create every starter
import { doctor } from "./doctor.mjs";
import { args, benchDir, existsSync, loadConfig, path, readJson, run } from "./lib.mjs";
import { selfcheck } from "./selfcheck.mjs";

const options = args();
console.log("1. Prerequisites\n");
const problems = await doctor();
if (problems.length) {
  console.log(`\nFix the problems above, then run npm run setup again.`);
  process.exit(1);
}

console.log("\n2. Starter projects\n");
const config = loadConfig();
const wanted = { ...config.versions, ...(options.midas ? { midas: String(options.midas) } : {}) };
const failed = [];
for (const framework of config.frameworks) {
  const info = path.join(config.startersDir, `${framework}.starter.json`);
  const current = existsSync(info) && existsSync(path.join(config.startersDir, framework, "node_modules")) ? readJson(info) : null;
  if (!options.fresh && current && JSON.stringify(current.versions) === JSON.stringify(wanted)) {
    console.log(`${framework}: already prepared`);
    continue;
  }
  try {
    run("node", [path.join(benchDir, "scripts/prepare.mjs"), "--framework", framework, ...(options.midas ? ["--midas", String(options.midas)] : [])], benchDir);
  } catch {
    failed.push(framework);
    console.log(`\n${framework}: could not create the starter (see the output above).`);
    if (framework === "midas") console.log(`Is midas@${wanted.midas} on npm? Check with: npm view create-midas dist-tags`);
  }
}

console.log("\n3. Harness self-check\n");
const failures = await selfcheck(config);
for (const failure of failures) console.log(`FAIL ${failure}`);

if (failed.length || failures.length) {
  console.log(`\nSetup did not finish: ${[...failed.map((name) => `${name} starter`), ...(failures.length ? ["self-check"] : [])].join(", ")}.`);
  process.exit(1);
}
console.log(`
Ready. Try one trial first to see the time and cost:

  npm run bench -- --framework midas --trials 1 --run try-1

Then the full benchmark (${config.frameworks.length} frameworks x ${config.trials} trials):

  npm run bench -- --run my-run --model <model-id>
  npm run report -- my-run
  npm run compare -- my-run <published-run>`);
