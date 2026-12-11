// Shared helpers for the agent app benchmark.
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const benchDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const repoRoot = path.resolve(benchDir, "../..");
export const isWindows = process.platform === "win32";

export function loadConfig() {
  const config = JSON.parse(readFileSync(path.join(benchDir, "bench.config.json"), "utf8"));
  const workRoot = config.workRoot ? path.resolve(benchDir, config.workRoot) : path.join(os.tmpdir(), "midas-agent-bench");
  const relative = path.relative(repoRoot, workRoot);
  if (!relative.startsWith("..") && !path.isAbsolute(relative)) {
    // Inside the repository the agent would load the repo's CLAUDE.md and could
    // resolve packages from its node_modules: the runs would not be independent.
    throw new Error(`workRoot must be outside the repository: ${workRoot}`);
  }
  return {
    ...config,
    workRoot,
    startersDir: path.join(workRoot, "starters"),
    trialsDir: path.join(workRoot, "trials"),
    resultsDir: path.join(benchDir, "results"),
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
const quote = (arg) => (isWindows && /[\s"&|<>^()*,]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg);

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
export function attempt(command, commandArgs, cwd, timeoutMs = 10 * 60_000) {
  return new Promise((resolve) => {
    const child = spawn(command, isWindows ? commandArgs.map(quote) : commandArgs, { cwd, shell: isWindows, env: { ...process.env, CI: "1" } });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, code, output: output.slice(-20_000) });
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
