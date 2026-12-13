// Shared helpers for the agent app benchmark.
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** An error in what the user asked for: printed without a stack trace. */
export class UsageError extends Error {}
process.on("uncaughtException", (error) => {
  if (!(error instanceof UsageError)) throw error;
  console.error(error.message);
  process.exit(2);
});

export const benchDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const repoRoot = path.resolve(benchDir, "../..");
export const isWindows = process.platform === "win32";

/**
 * Reads bench.config.json, or the file given with `--config <file>` (for example
 * a copy set up for another agent).
 */
export function loadConfig() {
  const flag = process.argv.indexOf("--config");
  const file = flag > 0 && process.argv[flag + 1] ? path.resolve(process.argv[flag + 1]) : path.join(benchDir, "bench.config.json");
  const config = JSON.parse(readFileSync(file, "utf8"));
  const workRoot = config.workRoot ? path.resolve(benchDir, config.workRoot) : path.join(os.tmpdir(), "midas-agent-bench");
  const relative = path.relative(repoRoot, workRoot);
  if (!relative.startsWith("..") && !path.isAbsolute(relative)) {
    // Inside the repository the agent would load the repo's CLAUDE.md and could
    // resolve packages from its node_modules: the runs would not be independent.
    throw new UsageError(`workRoot must be outside the repository: ${workRoot}`);
  }
  return {
    ...config,
    workRoot,
    startersDir: path.join(workRoot, "starters"),
    trialsDir: path.join(workRoot, "trials"),
    resultsDir: path.join(benchDir, "results"),
    publishedDir: path.join(benchDir, "published"),
  };
}

/**
 * Finds a run by id or path: your own runs in results/, then the published
 * runs in published/ (or the other way round). Returns its directory.
 */
export function findRun(config, id, { preferPublished = false } = {}) {
  const named = [path.join(config.resultsDir, id ?? ""), path.join(config.publishedDir, id ?? "")];
  const candidates = id ? [path.resolve(id), ...(preferPublished ? named.reverse() : named)] : [];
  if (!id && existsSync(config.resultsDir)) {
    const latest = readdirSync(config.resultsDir).filter((name) => existsSync(path.join(config.resultsDir, name, "run.json"))).sort().at(-1);
    if (latest) candidates.push(path.join(config.resultsDir, latest));
  }
  const found = candidates.find((directory) => existsSync(path.join(directory, "run.json")));
  if (!found) {
    throw new UsageError(id ? `No run named ${id} in results/ or published/` : "No runs in results/ yet");
  }
  return found;
}

/** The per-trial result files of a run, sorted by framework and trial. */
export function trialResults(runDir) {
  return readdirSync(runDir)
    .filter((file) => /^[a-z]+-\d+\.json$/.test(file))
    .map((file) => readJson(path.join(runDir, file)))
    .sort((a, b) => a.framework.localeCompare(b.framework) || a.trial - b.trial);
}

/** Reads a text file that may be gzipped (published transcripts are). */
export function readText(file) {
  if (!existsSync(file) && existsSync(`${file}.gz`)) file = `${file}.gz`;
  const bytes = readFileSync(file);
  return (file.endsWith(".gz") ? gunzipSync(bytes) : bytes).toString("utf8");
}

export function writeGzip(file, text) {
  writeFileSync(file, gzipSync(Buffer.from(text, "utf8"), { level: 9 }));
}

/** SHA-256 of the files that define the task, so runs on different task versions are not compared by mistake. */
export function taskHash() {
  const hash = createHash("sha256");
  for (const file of ["spec/SPEC.md", "spec/PROMPT.md", "spec/issues.json", "scripts/acceptance.mjs"]) {
    hash.update(file).update(readFileSync(path.join(benchDir, file)).toString("utf8").replace(/\r\n/g, "\n"));
  }
  return hash.digest("hex").slice(0, 16);
}

/** Output of a command, or null if it fails or is missing. */
export function probe(command, commandArgs, cwd = benchDir) {
  try {
    return execFileSync(command, isWindows ? commandArgs.map(quote) : commandArgs, { cwd, encoding: "utf8", shell: isWindows, stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 }).trim();
  } catch {
    return null;
  }
}

/** What a run was made with, recorded in run.json so others can match it. */
export function environment(config) {
  const commit = probe("git", ["rev-parse", "--short", "HEAD"]);
  const dirty = commit ? Boolean(probe("git", ["status", "--porcelain", "--", "."])) : null;
  return {
    harness: { commit, uncommittedChanges: dirty, taskHash: taskHash() },
    agentVersion: config.agent.versionArgs ? probe(config.agent.command, config.agent.versionArgs) : null,
    node: process.version,
    os: `${os.type()} ${os.release()} ${os.arch()}`,
  };
}

/** Parses `--name value` and `--flag` arguments. */
export function args(argv = process.argv.slice(2)) {
  const options = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const name = argv[i].slice(2);
      options[name] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
    } else {
      options._.push(argv[i]);
    }
  }
  return options;
}

/** Quotes an argument for cmd.exe when a shell is needed on Windows. */
export const quote = (arg) => (isWindows && /[\s"&|<>^()*,]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg);

/** Runs a command, streaming its output; throws on failure. */
export function run(command, commandArgs, cwd, options = {}) {
  console.log(`$ ${[command, ...commandArgs].join(" ")}   (${cwd})`);
  return execFileSync(command, isWindows ? commandArgs.map(quote) : commandArgs, {
    cwd,
    stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    encoding: "utf8",
    shell: isWindows,
    env: { ...process.env, ...options.env },
    timeout: options.timeoutMs,
  });
}

/** Runs a command and reports whether it succeeded, with its combined output. */
export function attempt(command, commandArgs, cwd, timeoutMs = 10 * 60_000, { keep = 20_000, env = {} } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, isWindows ? commandArgs.map(quote) : commandArgs, { cwd, shell: isWindows, env: { ...process.env, CI: "1", ...env } });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, code, output: keep ? output.slice(-keep) : output });
    });
  });
}

export function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

export function writeJson(file, value) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function copyDir(from, to) {
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}

/** The directory containing the built app's index.html (Angular nests it under dist/<name>/browser). */
export function findDist(project) {
  const queue = [path.join(project, "dist")];
  while (queue.length) {
    const directory = queue.shift();
    if (!existsSync(directory)) {
      continue;
    }
    if (existsSync(path.join(directory, "index.html"))) {
      return directory;
    }
    for (const entry of readdirSync(directory)) {
      const full = path.join(directory, entry);
      if (statSync(full).isDirectory()) {
        queue.push(full);
      }
    }
  }
  return null;
}

export { existsSync, mkdirSync, path, readFileSync, rmSync, writeFileSync };
