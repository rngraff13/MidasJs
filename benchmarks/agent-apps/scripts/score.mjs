#!/usr/bin/env node
// Scores one finished project: build, tests, acceptance checks, size of the change,
// and (given the agent's transcript) how the agent got there.
//
//   node scripts/score.mjs <project-dir> [transcript.jsonl]
//
// Useful on its own to re-score a trial, or to check the harness against a
// hand-written reference implementation.
import { createServer } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { acceptance } from "./acceptance.mjs";
import { args, attempt, benchDir, existsSync, findDist, loadConfig, path } from "./lib.mjs";
import { transcriptMetrics } from "./transcript.mjs";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain", ".xml": "application/xml" };

/** Serves a built app like a static host with a single-page-app fallback. */
function serve(dist) {
  const seed = readFileSync(path.join(benchDir, "spec/issues.json"));
  // Midas writes spa.html as the fallback when the app also has static pages.
  const fallback = existsSync(path.join(dist, "spa.html")) ? "spa.html" : "index.html";
  const server = createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    if (pathname === "/api/issues.json") {
      response.writeHead(200, { "content-type": "application/json" }).end(seed);
      return;
    }
    let file = path.join(dist, pathname);
    if (!file.startsWith(dist)) {
      response.writeHead(403).end();
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) {
      file = path.join(file, "index.html");
    }
    if (!existsSync(file)) {
      if (path.extname(pathname)) {
        response.writeHead(404).end();
        return;
      }
      file = path.join(dist, fallback);
    }
    response.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` })));
}

async function diffStat(project) {
  await attempt("git", ["-c", "core.autocrlf=false", "add", "-A"], project);
  const stat = await attempt("git", ["diff", "--cached", "--numstat", "HEAD", "--", ".", ":(exclude)package-lock.json"], project);
  let files = 0;
  let added = 0;
  let removed = 0;
  for (const line of stat.output.trim().split(/\r?\n/).filter(Boolean)) {
    const [plus, minus] = line.split("\t");
    files++;
    added += Number(plus) || 0;
    removed += Number(minus) || 0;
  }
  return { files, added, removed };
}

/** The agent's changes to the starter as a patch (lockfile excluded), so others can rebuild and re-score the trial. */
export async function changePatch(project) {
  await attempt("git", ["-c", "core.autocrlf=false", "add", "-A"], project);
  const diff = await attempt("git", ["-c", "core.autocrlf=false", "diff", "--cached", "--binary", "HEAD", "--", ".", ":(exclude)package-lock.json"], project, 60_000, { keep: 0 });
  return diff.ok ? diff.output : null;
}

export async function scoreProject(project, transcript, config = loadConfig()) {
  const result = { project, scoredAt: new Date().toISOString() };
  const build = await attempt("npm", ["run", "build"], project);
  result.build = { ok: build.ok, output: build.ok ? undefined : build.output.slice(-4000) };
  const test = await attempt("npm", ["test"], project);
  result.test = { ok: test.ok, output: test.ok ? undefined : test.output.slice(-4000) };

  const dist = build.ok ? findDist(project) : null;
  if (dist) {
    const { server, url } = await serve(dist);
    try {
      result.acceptance = await acceptance(url, config.chrome);
    } finally {
      server.close();
    }
  } else {
    result.acceptance = [];
  }
  result.acceptancePassed = result.acceptance.filter((check) => check.ok).length;
  result.diff = await diffStat(project);
  if (transcript && (existsSync(transcript) || existsSync(`${transcript}.gz`))) {
    result.agent = transcriptMetrics(transcript, config.agent.transcript);
  }
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = args();
  const [project, transcript] = options._;
  if (!project) {
    console.error("usage: node scripts/score.mjs <project-dir> [transcript.jsonl]");
    process.exit(2);
  }
  const result = await scoreProject(path.resolve(project), transcript && path.resolve(transcript));
  const { CHECKS } = await import("./acceptance.mjs");
  console.log(`build: ${result.build.ok ? "ok" : "FAILED"}   test: ${result.test.ok ? "ok" : "FAILED"}   acceptance: ${result.acceptancePassed}/${CHECKS.length}`);
  for (const check of result.acceptance) {
    console.log(`  ${check.ok ? "ok  " : "FAIL"} ${check.name}${check.ok ? "" : `: ${check.error}`}`);
  }
  if (!result.build.ok) console.log(result.build.output);
  if (!result.test.ok) console.log(result.test.output);
  console.log(`diff: ${result.diff.files} files, +${result.diff.added} -${result.diff.removed}`);
  if (result.agent) console.log(JSON.stringify(result.agent, null, 2));
}
