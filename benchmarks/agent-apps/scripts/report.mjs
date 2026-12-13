#!/usr/bin/env node
// Summarizes a run: medians per framework, plus per-trial rows.
//
//   node scripts/report.mjs <run>     writes REPORT.md in the run's directory
//
// <run> is a run id in results/ or published/, or a path to a run directory.
import { pathToFileURL } from "node:url";
import { CHECKS } from "./acceptance.mjs";
import { args, findRun, loadConfig, path, readJson, trialResults, writeFileSync } from "./lib.mjs";

const median = (values) => {
  const sorted = values.filter((value) => typeof value === "number").sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
export const fmt = (value, digits = 0) => (value === null || value === undefined ? "-" : Number(value).toFixed(digits));
const tokens = (agent) => (agent ? agent.tokens.input + agent.tokens.output + agent.tokens.cacheRead + agent.tokens.cacheWrite : null);

/** The measures shown per framework, in report order. */
export const MEASURES = [
  { label: "Acceptance (%)", read: (r) => (100 * r.acceptancePassed) / CHECKS.length },
  { label: "Tool calls", read: (r) => r.agent?.toolCalls },
  { label: "Tool errors", read: (r) => r.agent?.toolErrors },
  { label: "Looks before first edit", read: (r) => r.agent?.looksBeforeFirstEdit },
  { label: "Turns", read: (r) => r.agent?.turns },
  { label: "Tokens (all)", read: (r) => tokens(r.agent) },
  { label: "Output tokens", read: (r) => r.agent?.tokens.output },
  { label: "Cost (USD)", read: (r) => r.agent?.costUsd, digits: 2 },
  { label: "Agent minutes", read: (r) => r.agentRun.wallMs / 60000, digits: 1 },
  { label: "Lines added", read: (r) => r.diff.added },
];

/** Medians and pass rates per framework. */
export function summarize(runDir) {
  const run = readJson(path.join(runDir, "run.json"));
  const results = trialResults(runDir);
  const frameworks = {};
  for (const framework of run.frameworks) {
    const items = results.filter((result) => result.framework === framework);
    if (!items.length) continue;
    frameworks[framework] = {
      trials: items.length,
      buildOk: items.filter((r) => r.build.ok).length,
      testOk: items.filter((r) => r.test.ok).length,
      medians: Object.fromEntries(MEASURES.map((measure) => [measure.label, median(items.map(measure.read))])),
    };
  }
  return { run, results, frameworks };
}

/** One line saying what a run was made with. */
export function describeRun(run) {
  const env = run.environment;
  const midas = run.starters?.midas?.["@midasjs/core"];
  return [
    `Agent: ${run.agent?.name ?? run.agent?.command}${env?.agentVersion ? ` ${env.agentVersion}` : ""}`,
    `model: ${run.model ?? "agent default"}`,
    midas ? `Midas ${midas}` : null,
    env?.harness?.taskHash ? `task ${env.harness.taskHash}` : null,
    env?.harness?.commit ? `harness ${env.harness.commit}${env.harness.uncommittedChanges ? " (with uncommitted changes)" : ""}` : null,
  ].filter(Boolean).join(", ");
}

export function renderReport(runDir) {
  const { run, results, frameworks } = summarize(runDir);
  const lines = [
    `# Agent app benchmark: ${run.runId}`,
    "",
    `${describeRun(run)}. Trials per framework: ${run.trials}. Acceptance checks: ${CHECKS.length}.`,
  ];
  if (run.starters) {
    lines.push("", "Starters:", "");
    for (const [framework, installed] of Object.entries(run.starters)) {
      lines.push(`- ${framework}: ${Object.entries(installed ?? {}).map(([name, version]) => `${name} ${version}`).join(", ")}`);
    }
  }
  lines.push("", "## Medians", "", `| Framework | Build ok | Tests ok | ${MEASURES.map((m) => m.label).join(" | ")} |`, `|---|---|---|${MEASURES.map(() => "---").join("|")}|`);
  for (const [framework, summary] of Object.entries(frameworks)) {
    lines.push(`| ${framework} | ${summary.buildOk}/${summary.trials} | ${summary.testOk}/${summary.trials} | ${MEASURES.map((m) => fmt(summary.medians[m.label], m.digits)).join(" | ")} |`);
  }
  lines.push("", "## Trials", "", "| Trial | Acceptance | Build | Tests | Tool calls | By tool | Shell commands | Cost (USD) | Minutes | Finished |", "|---|---|---|---|---|---|---|---|---|---|");
  for (const r of results) {
    const byTool = Object.entries(r.agent?.byTool ?? {}).map(([name, count]) => `${name} ${count}`).join(", ");
    const bash = Object.entries(r.agent?.bash ?? {}).map(([name, count]) => `${name} ${count}`).join(", ");
    lines.push(`| ${r.framework}-${r.trial} | ${r.acceptancePassed}/${CHECKS.length} | ${r.build.ok ? "ok" : "fail"} | ${r.test.ok ? "ok" : "fail"} | ${r.agent?.toolCalls ?? "-"} | ${byTool} | ${bash} | ${fmt(r.agent?.costUsd, 2)} | ${fmt(r.agentRun.wallMs / 60000, 1)} | ${r.agent?.finished ? r.agent.resultSubtype : "no"} |`);
  }
  lines.push("", "## Failed checks", "");
  const failed = results.flatMap((r) => r.acceptance.filter((c) => !c.ok).map((check) => `- ${r.framework}-${r.trial}, ${check.name}: ${check.error}`));
  lines.push(...(failed.length ? failed : ["None."]));
  return `${lines.join("\n")}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const runDir = findRun(loadConfig(), args()._[0]);
  const report = renderReport(runDir);
  writeFileSync(path.join(runDir, "REPORT.md"), report);
  console.log(report);
}
