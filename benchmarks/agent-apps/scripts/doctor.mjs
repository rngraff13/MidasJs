#!/usr/bin/env node
// Checks that this machine can run the benchmark, and says how to fix what is missing.
//
//   node scripts/doctor.mjs
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { benchDir, loadConfig, path, probe, readJson } from "./lib.mjs";

export async function doctor({ quiet = false } = {}) {
  const problems = [];
  const log = (ok, label, detail = "") => {
    if (!ok) problems.push(label);
    if (!quiet || !ok) console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? `: ${detail}` : ""}`);
  };

  const [major, minor] = process.versions.node.split(".").map(Number);
  log((major === 22 && minor >= 22) || (major === 24 && minor >= 15) || major >= 26, "Node.js", `${process.version} (needs 22.22.2+, 24.15+, or 26+)`);
  log(Boolean(probe("git", ["--version"])), "git", probe("git", ["--version"]) ?? "not found on PATH");
  log(Boolean(probe("npm", ["--version"])), "npm", probe("npm", ["--version"]) ?? "not found on PATH");
  const installed = existsSync(path.join(benchDir, "node_modules/playwright-core"));
  log(installed, "harness dependencies", installed ? "" : "run npm install in benchmarks/agent-apps");

  let config;
  try {
    config = loadConfig();
    log(true, "work directory", config.workRoot);
  } catch (error) {
    log(false, "work directory", error.message);
    return problems;
  }

  try {
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch(config.chrome ? { executablePath: config.chrome, headless: true } : { channel: "chrome", headless: true });
    const version = browser.version();
    await browser.close();
    log(true, "Chrome", version);
  } catch (error) {
    log(false, "Chrome", `${error.message.split("\n")[0]}. Install Google Chrome, or set "chrome" in bench.config.json to a Chrome or Chromium executable.`);
  }

  const agent = config.agent;
  const version = agent.versionArgs ? probe(agent.command, agent.versionArgs) : probe(agent.command, ["--help"]) && "found";
  log(Boolean(version), `agent (${agent.name ?? agent.command})`, version ?? `"${agent.command}" not found on PATH. Install it and sign in, or change "agent" in bench.config.json.`);

  for (const framework of config.frameworks) {
    const info = path.join(config.startersDir, `${framework}.starter.json`);
    const ready = existsSync(info);
    const versions = ready ? Object.entries(readJson(info).installed ?? {}).map(([name, value]) => `${name} ${value}`).join(", ") : "not prepared yet: npm run prepare-starters";
    if (!quiet) console.log(`${ready ? "ok  " : "--  "} ${framework} starter: ${versions || "prepared"}`);
  }
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = await doctor();
  console.log(problems.length ? `\n${problems.length} problem(s) to fix before running.` : "\nReady.");
  process.exit(problems.length ? 1 : 0);
}
