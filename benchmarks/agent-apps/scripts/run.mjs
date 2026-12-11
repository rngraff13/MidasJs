#!/usr/bin/env node
// Runs the benchmark: for each trial, copies each framework's starter to a fresh
// directory, has the agent build SPEC.md there, and scores the result.
//
//   node scripts/run.mjs                          every framework, config.trials times
//   node scripts/run.mjs --framework midas --trials 1
//   node scripts/run.mjs --model claude-sonnet-5-5 --run sonnet-a
//
// Frameworks are interleaved (midas, react, angular, midas, ...) so that changes
// in API latency or load over the run affect them evenly. Results go to
// results/<run>/<framework>-<n>.json, transcripts next to them.
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { args, benchDir, copyDir, existsSync, isWindows, loadConfig, mkdirSync, path, readFileSync, writeJson } from "./lib.mjs";
import { scoreProject } from "./score.mjs";

const config = loadConfig();
const options = args();
const frameworks = options.framework ? [options.framework] : config.frameworks;
const trials = Number(options.trials ?? config.trials);
const model = options.model ?? config.agent.model;
const runId = options.run ?? new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const runDir = path.join(config.resultsDir, runId);
const prompt = readFileSync(path.join(benchDir, "spec/PROMPT.md"), "utf8");

for (const framework of frameworks) {
  if (!existsSync(path.join(config.startersDir, framework))) {
    console.error(`No ${framework} starter. Run: npm run prepare-starters -- --framework ${framework}`);
    process.exit(2);
  }
}

/** Runs the agent in `cwd` with the prompt on stdin; the transcript streams to `transcriptFile`. */
function runAgent(cwd, transcriptFile) {
  const agentArgs = [...config.agent.args, ...(model ? ["--model", model] : [])];
  const quoted = isWindows ? agentArgs.map((arg) => (/[\s"&|<>^()*,]/.test(arg) ? `"${arg}"` : arg)) : agentArgs;
  return new Promise((resolve) => {
    const started = Date.now();
    const out = createWriteStream(transcriptFile);
    const child = spawn(config.agent.command, quoted, { cwd, shell: isWindows, env: { ...process.env, CI: "1" } });
    let stderr = "";
    child.stdout.pipe(out);
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const timer = setTimeout(() => child.kill(), config.agent.timeoutMinutes * 60_000);
    child.on("close", (code) => {
      clearTimeout(timer);
      out.end();
      resolve({ exitCode: code, wallMs: Date.now() - started, stderr: stderr.slice(-4000) });
    });
    child.stdin.end(prompt);
  });
}

mkdirSync(runDir, { recursive: true });
writeJson(path.join(runDir, "run.json"), { runId, startedAt: new Date().toISOString(), model, frameworks, trials, agent: config.agent, versions: config.versions });
for (let trial = 1; trial <= trials; trial++) {
  for (const framework of frameworks) {
    const name = `${framework}-${trial}`;
    const project = path.join(config.trialsDir, runId, name);
    console.log(`\n=== ${name}: ${project}`);
    copyDir(path.join(config.startersDir, framework), project);
    const transcript = path.join(runDir, `${name}.jsonl`);
    const agent = await runAgent(project, transcript);
    console.log(`agent exited with ${agent.exitCode} after ${Math.round(agent.wallMs / 1000)}s; scoring`);
    const result = await scoreProject(project, transcript, config);
    writeJson(path.join(runDir, `${name}.json`), { framework, trial, model, agentRun: agent, ...result });
    console.log(`build ${result.build.ok ? "ok" : "FAILED"}, test ${result.test.ok ? "ok" : "FAILED"}, acceptance ${result.acceptancePassed}/${result.acceptance.length || "-"}, ${result.agent?.toolCalls ?? "?"} tool calls`);
  }
}
console.log(`\nDone. Report: npm run report -- ${runId}`);
