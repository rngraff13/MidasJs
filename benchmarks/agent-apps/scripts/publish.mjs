#!/usr/bin/env node
// Copies one of your runs from results/ (not committed) to published/ (committed),
// so others can compare against it and re-score its trials.
//
//   node scripts/publish.mjs <run> [--note "what this run was for"]
//
// What is published, per trial: the scores (.json), the agent's changes (.patch),
// and the transcript (.jsonl.gz). Local paths, your home directory, and your user
// name are replaced with placeholders. Read the summary it prints, and look over
// the files before committing them: transcripts contain everything the agent saw
// and wrote.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { args, existsSync, findRun, loadConfig, mkdirSync, path, readFileSync, readJson, readText, rmSync, UsageError, writeFileSync, writeGzip } from "./lib.mjs";
import { describeRun, renderReport, summarize } from "./report.mjs";

/** Replacements that take local details out of published text. */
function scrubber(config) {
  const user = os.userInfo().username;
  const pairs = [];
  const add = (from, to) => {
    if (!from) return;
    // Plain, JSON-escaped (doubled backslashes), and forward-slash spellings.
    for (const variant of new Set([from, from.replace(/\\/g, "\\\\"), from.replace(/\\/g, "/")])) {
      pairs.push([variant, to]);
    }
  };
  add(config.workRoot, "<work>");
  add(os.tmpdir(), "<tmp>");
  add(os.homedir(), "<home>");
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const userPattern = user && user.length > 2 ? new RegExp(`([\\\\/])${escape(user)}(?=[\\\\/"])`, "gi") : null;
  return (text) => {
    for (const [from, to] of pairs) text = text.split(from).join(to);
    // Windows also spells paths with a lowercase drive letter.
    for (const [from, to] of pairs) if (/^[A-Z]:/.test(from)) text = text.split(from[0].toLowerCase() + from.slice(1)).join(to);
    return userPattern ? text.replace(userPattern, "$1<user>") : text;
  };
}

/** Checks for private details that should not appear in published files, with what they are. */
function privateChecks() {
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const user = os.userInfo().username;
  const checks = [[new RegExp(escape(os.homedir()).replace(/\\\\/g, "[\\\\/]+"), "i"), "your home directory"]];
  if (user.length > 2) checks.push([new RegExp(`[\\\\/]${escape(user)}[\\\\/]`, "i"), "your user name in a path"]);
  try {
    const email = execFileSync("git", ["config", "user.email"], { encoding: "utf8" }).trim();
    if (email) checks.push([new RegExp(escape(email), "i"), "your git email"]);
  } catch {}
  return checks;
}

export function publish(runId, note) {
  const config = loadConfig();
  const source = findRun(config, runId);
  if (path.dirname(source) !== config.resultsDir) throw new UsageError(`${runId} is not one of your runs in results/`);
  const name = path.basename(source);
  const target = path.join(config.publishedDir, name);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  const scrub = scrubber(config);
  const written = [];

  const run = readJson(path.join(source, "run.json"));
  if (note) run.note = note;
  writeFileSync(path.join(target, "run.json"), scrub(`${JSON.stringify(run, null, 2)}\n`));
  written.push("run.json");
  for (const file of readdirSync(source).sort()) {
    const text = () => scrub(readFileSync(path.join(source, file), "utf8"));
    if (/^[a-z]+-\d+\.json$/.test(file) || file.endsWith(".patch")) {
      writeFileSync(path.join(target, file), text());
      written.push(file);
    } else if (file.endsWith(".jsonl")) {
      writeGzip(path.join(target, `${file}.gz`), text());
      written.push(`${file}.gz`);
    }
  }
  writeFileSync(path.join(target, "REPORT.md"), renderReport(target));
  written.push("REPORT.md");

  // Anything private that the replacements missed.
  const leaks = [];
  const checks = privateChecks();
  for (const file of written) {
    const content = readText(path.join(target, file));
    for (const [pattern, what] of checks) if (pattern.test(content)) leaks.push(`${file} contains ${what}`);
  }
  writeIndex(config);
  return { target, written, leaks, summary: summarize(target) };
}

/** published/README.md: one row per published run. */
function writeIndex(config) {
  const runs = readdirSync(config.publishedDir)
    .filter((name) => existsSync(path.join(config.publishedDir, name, "run.json")))
    .sort()
    .map((name) => summarize(path.join(config.publishedDir, name)));
  const lines = [
    "# Published runs",
    "",
    "Runs of this benchmark published by the Midas maintainers, so you can compare your own runs with them (`npm run compare`) and rebuild and re-score any trial (`npm run rescore`). See [../README.md](../README.md).",
    "",
    "| Run | Made with | Acceptance (median %) | Cost per trial (median USD) | Note |",
    "|---|---|---|---|---|",
  ];
  for (const { run, frameworks } of runs) {
    const per = (label, digits = 0) => Object.entries(frameworks).map(([framework, s]) => `${framework} ${s.medians[label] === null ? "-" : s.medians[label].toFixed(digits)}`).join(", ");
    lines.push(`| [${run.runId}](${run.runId}/REPORT.md) | ${describeRun(run)} | ${per("Acceptance (%)")} | ${per("Cost (USD)", 2)} | ${run.note ?? ""} |`);
  }
  writeFileSync(path.join(config.publishedDir, "README.md"), `${lines.join("\n")}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = args();
  if (!options._[0]) {
    console.error('usage: npm run publish-run -- <run> [--note "..."]');
    process.exit(2);
  }
  const { target, written, leaks, summary } = publish(options._[0], typeof options.note === "string" ? options.note : undefined);
  console.log(`Published ${summary.results.length} trial(s) to ${path.relative(process.cwd(), target) || target}: ${written.length} files.`);
  if (leaks.length) {
    console.log("\nCheck these before committing; the automatic replacements missed them:");
    for (const leak of leaks) console.log(`  ${leak}`);
    process.exitCode = 1;
  } else {
    console.log("No local paths, user name, or git email left in the published files.");
  }
  console.log("Look over the files, then commit published/.");
}
