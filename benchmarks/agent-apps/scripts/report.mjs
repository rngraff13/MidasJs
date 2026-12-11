#!/usr/bin/env node
// Summarizes a run: medians per framework, plus per-trial rows.
//
//   node scripts/report.mjs <run-id>     writes results/<run-id>/REPORT.md
import { readdirSync } from "node:fs";
import { CHECKS } from "./acceptance.mjs";
import { args, loadConfig, path, readJson, writeFileSync } from "./lib.mjs";

const config = loadConfig();
const runId = args()._[0] ?? readdirSync(config.resultsDir).sort().at(-1);
const runDir = path.join(config.resultsDir, runId);
const run = readJson(path.join(runDir, "run.json"));
const results = readdirSync(runDir)
  .filter((file) => /^[a-z]+-\d+\.json$/.test(file))
  .map((file) => readJson(path.join(runDir, file)))
  .sort((a, b) => a.framework.localeCompare(b.framework) || a.trial - b.trial);

const median = (values) => {
  const sorted = values.filter((value) => typeof value === "number").sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const fmt = (value, digits = 0) => (value === null || value === undefined ? "-" : Number(value).toFixed(digits));
const tokens = (agent) => (agent ? agent.tokens.input + agent.tokens.output + agent.tokens.cacheRead + agent.tokens.cacheWrite : null);
const rate = (items, test) => `${items.filter(test).length}/${items.length}`;

const lines = [
  `# Agent app benchmark: ${runId}`,
  "",
  `Model: ${run.model ?? "agent default"}. Trials per framework: ${run.trials}. Acceptance checks: ${CHECKS.length}.`,
  "",
  "## Medians",
  "",
  "| Framework | Acceptance | Build ok | Tests ok | Tool calls | Tool errors | Looks before first edit | Turns | Tokens (all) | Output tokens | Cost (USD) | Agent minutes | Lines added |",
  "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
];
for (const framework of run.frameworks) {
  const items = results.filter((result) => result.framework === framework);
  if (!items.length) continue;
  const m = (read) => median(items.map(read));
  lines.push(
    `| ${framework} | ${fmt(m((r) => (100 * r.acceptancePassed) / CHECKS.length))}% | ${rate(items, (r) => r.build.ok)} | ${rate(items, (r) => r.test.ok)} | ${fmt(m((r) => r.agent?.toolCalls))} | ${fmt(m((r) => r.agent?.toolErrors))} | ${fmt(m((r) => r.agent?.looksBeforeFirstEdit))} | ${fmt(m((r) => r.agent?.turns))} | ${fmt(m((r) => tokens(r.agent)))} | ${fmt(m((r) => r.agent?.tokens.output))} | ${fmt(m((r) => r.agent?.costUsd), 2)} | ${fmt(m((r) => r.agentRun.wallMs / 60000), 1)} | ${fmt(m((r) => r.diff.added))} |`,
  );
}
lines.push("", "## Trials", "", "| Trial | Acceptance | Build | Tests | Tool calls | By tool | Shell commands | Cost (USD) | Minutes | Finished |", "|---|---|---|---|---|---|---|---|---|---|");
for (const r of results) {
  const byTool = Object.entries(r.agent?.byTool ?? {}).map(([name, count]) => `${name} ${count}`).join(", ");
  const bash = Object.entries(r.agent?.bash ?? {}).map(([name, count]) => `${name} ${count}`).join(", ");
  lines.push(`| ${r.framework}-${r.trial} | ${r.acceptancePassed}/${CHECKS.length} | ${r.build.ok ? "ok" : "fail"} | ${r.test.ok ? "ok" : "fail"} | ${r.agent?.toolCalls ?? "-"} | ${byTool} | ${bash} | ${fmt(r.agent?.costUsd, 2)} | ${fmt(r.agentRun.wallMs / 60000, 1)} | ${r.agent?.finished ? r.agent.resultSubtype : "no"} |`);
}
lines.push("", "## Failed checks", "");
for (const r of results) {
  for (const check of r.acceptance.filter((c) => !c.ok)) {
    lines.push(`- ${r.framework}-${r.trial}, ${check.name}: ${check.error}`);
  }
}
const report = `${lines.join("\n")}\n`;
writeFileSync(path.join(runDir, "REPORT.md"), report);
console.log(report);
