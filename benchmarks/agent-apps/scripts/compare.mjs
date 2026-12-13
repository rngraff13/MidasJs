#!/usr/bin/env node
// Compares the medians of two or more runs side by side, for example your run
// against a published one.
//
//   node scripts/compare.mjs <run> <run> [...]
//
// Runs are ids in results/ or published/, or paths to run directories.
import { args, findRun, loadConfig } from "./lib.mjs";
import { describeRun, fmt, MEASURES, summarize } from "./report.mjs";

const config = loadConfig();
const ids = args()._;
if (ids.length < 2) {
  console.error("usage: npm run compare -- <run> <run> [...]");
  process.exit(2);
}
const runs = ids.map((id) => summarize(findRun(config, id)));
const lines = ["# Comparison", ""];
for (const { run } of runs) lines.push(`- **${run.runId}**: ${describeRun(run)}. ${run.trials} trial(s) per framework.`);
const hashes = new Set(runs.map(({ run }) => run.environment?.harness?.taskHash ?? "unknown"));
if (hashes.size > 1) lines.push("", "Warning: these runs used different versions of the task or the checks (see the task hashes), so their scores are not directly comparable.");

const frameworks = [...new Set(runs.flatMap(({ frameworks }) => Object.keys(frameworks)))];
for (const framework of frameworks) {
  lines.push("", `## ${framework}`, "", `| Measure (median) | ${runs.map(({ run }) => run.runId).join(" | ")} |`, `|---|${runs.map(() => "---").join("|")}|`);
  const cell = (summary, read) => (summary ? read(summary) : "-");
  lines.push(`| Trials | ${runs.map(({ frameworks: f }) => cell(f[framework], (s) => s.trials)).join(" | ")} |`);
  lines.push(`| Build ok | ${runs.map(({ frameworks: f }) => cell(f[framework], (s) => `${s.buildOk}/${s.trials}`)).join(" | ")} |`);
  lines.push(`| Tests ok | ${runs.map(({ frameworks: f }) => cell(f[framework], (s) => `${s.testOk}/${s.trials}`)).join(" | ")} |`);
  for (const measure of MEASURES) {
    lines.push(`| ${measure.label} | ${runs.map(({ frameworks: f }) => cell(f[framework], (s) => fmt(s.medians[measure.label], measure.digits))).join(" | ")} |`);
  }
}
console.log(`${lines.join("\n")}\n`);
