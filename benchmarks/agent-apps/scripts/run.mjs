#!/usr/bin/env node
// Runs the benchmark: for each trial, copies each framework's starter to a fresh
// directory, has the agent build SPEC.md there, and scores the result.
//
//   node scripts/run.mjs                          every framework, config.trials times
//   node scripts/run.mjs --framework midas --trials 1
//   node scripts/run.mjs --model claude-sonnet-5-5 --run sonnet-a
//   node scripts/run.mjs --run sonnet-a --resume  finish a run that was interrupted
//   node scripts/run.mjs --yes                    do not ask before starting
//
// Frameworks are interleaved (midas, react, angular, midas, ...) so that changes
// in API latency or load over the run affect them evenly. Results go to
// results/<run>/: <framework>-<n>.json, the transcript (.jsonl), and the agent's
// changes (.patch).
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { createInterface } from "node:readline/promises";
import { args, benchDir, copyDir, environment, existsSync, isWindows, loadConfig, mkdirSync, path, quote, readFileSync, readJson, writeFileSync, writeJson } from "./lib.mjs";
import { changePatch, scoreProject } from "./score.mjs";

const config = loadConfig();
const options = args();
const runId = options.run ?? new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const runDir = path.join(config.resultsDir, runId);
const resuming = Boolean(options.resume);
if (resuming && !existsSync(path.join(runDir, "run.json"))) {
  console.error(`Nothing to resume: results/${runId}/run.json does not exist.`);
  process.exit(2);
}
if (!resuming && existsSync(path.join(runDir, "run.json"))) {
  console.error(`results/${runId} already exists. Use --resume to finish it, or pick another --run name.`);
  process.exit(2);
}
// A resumed run keeps its original settings, so its trials stay comparable.
const saved = resuming ? readJson(path.join(runDir, "run.json")) : null;
const frameworks = saved?.frameworks ?? (options.framework ? String(options.framework).split(",") : config.frameworks);
const trials = saved?.trials ?? Number(options.trials ?? config.trials);
const model = saved ? saved.model : (options.model ?? config.agent.model);
const prompt = readFileSync(path.join(benchDir, "spec/PROMPT.md"), "utf8");

for (const framework of frameworks) {
  if (!existsSync(path.join(config.startersDir, framework))) {
    console.error(`No ${framework} starter. Run: npm run prepare-starters -- --framework ${framework}`);
    process.exit(2);
  }
}

const done = (name) => existsSync(path.join(runDir, `${name}.json`));
const pending = [];
for (let trial = 1; trial <= trials; trial++) {
  for (const framework of frameworks) {
    if (!done(`${framework}-${trial}`)) pending.push({ framework, trial });
  }
}
if (!pending.length) {
  console.log(`Every trial of ${runId} is done. Report: npm run report -- ${runId}`);
  process.exit(0);
}

console.log(`Run ${runId}: ${pending.length} trial(s) of ${frameworks.join(", ")} with ${config.agent.name ?? config.agent.command}, model ${model ?? "(agent default)"}.`);
console.log(`Each trial is a full agent session (often 5-30 minutes). The agent's usage is billed to your account.`);
if (!options.yes && process.stdin.isTTY) {
  const answer = await createInterface({ input: process.stdin, output: process.stdout }).question("Start? [y/N] ");
  if (!/^y(es)?$/i.test(answer.trim())) process.exit(1);
}

/** Runs the agent in `cwd` with the prompt on stdin; the transcript streams to `transcriptFile`. */
function runAgent(cwd, transcriptFile) {
  const modelArgs = model ? (config.agent.modelArgs ?? ["--model", "{model}"]).map((arg) => arg.replace("{model}", model)) : [];
  const agentArgs = [...config.agent.args, ...modelArgs];
  return new Promise((resolve) => {
    const started = Date.now();
    const out = createWriteStream(transcriptFile);
    const child = spawn(config.agent.command, isWindows ? agentArgs.map(quote) : agentArgs, { cwd, shell: isWindows, env: { ...process.env, CI: "1" } });
    let stderr = "";
    child.stdout.pipe(out);
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const timer = setTimeout(() => child.kill(), config.agent.timeoutMinutes * 60_000);
    child.on("error", (error) => (stderr += String(error)));
    child.on("close", (code) => {
      clearTimeout(timer);
      out.end();
      resolve({ exitCode: code, wallMs: Date.now() - started, stderr: stderr.slice(-4000) });
    });
    child.stdin.end(prompt);
  });
}

mkdirSync(runDir, { recursive: true });
if (!saved) {
  const starters = Object.fromEntries(frameworks.map((framework) => [framework, readJson(path.join(config.startersDir, `${framework}.starter.json`)).installed]));
  writeJson(path.join(runDir, "run.json"), {
    runId,
    startedAt: new Date().toISOString(),
    model,
    frameworks,
    trials,
    agent: config.agent,
    versions: config.versions,
    starters,
    environment: environment(config),
  });
}
for (const { framework, trial } of pending) {
  const name = `${framework}-${trial}`;
  const project = path.join(config.trialsDir, runId, name);
  console.log(`\n=== ${name}: ${project}`);
  copyDir(path.join(config.startersDir, framework), project);
  const transcript = path.join(runDir, `${name}.jsonl`);
  const agent = await runAgent(project, transcript);
  console.log(`agent exited with ${agent.exitCode} after ${Math.round(agent.wallMs / 1000)}s; scoring`);
  if (agent.exitCode !== 0 && agent.stderr) console.log(agent.stderr.trim().split("\n").slice(-5).join("\n"));
  const patch = await changePatch(project);
  if (patch !== null) writeFileSync(path.join(runDir, `${name}.patch`), patch);
  const result = await scoreProject(project, transcript, config);
  writeJson(path.join(runDir, `${name}.json`), { framework, trial, model, agentRun: agent, ...result });
  console.log(`build ${result.build.ok ? "ok" : "FAILED"}, test ${result.test.ok ? "ok" : "FAILED"}, acceptance ${result.acceptancePassed}/${result.acceptance.length || "-"}, ${result.agent?.toolCalls ?? "?"} tool calls`);
}
console.log(`\nDone. Report: npm run report -- ${runId}`);
