#!/usr/bin/env node
// Replays the tutorial (site/content/tutorial/*.md) against a fresh project, the
// way a reader would follow it, and checks that the result is examples/tutorial.
//
// Each chapter's steps run in order:
//   ```mds            each line is an mds command (run in-process)
//   ```file <path>    writes the block as the full content of <path>
//   ```delete         deletes each listed path
// Other fences (bash, ts, ...) are prose. After each chapter `mds verify` must pass.
//
//   npm run tutorial:check                checks that examples/tutorial and the site's
//                                          change highlighting are up to date (CI)
//   npm run tutorial:check -- --update    rewrites examples/tutorial/src and
//                                          site/content/tutorial/previous.json
//   npm run tutorial:check -- --keep      keeps the replayed project in .tmp/
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const update = process.argv.includes("--update");
const keep = process.argv.includes("--keep");
const chaptersDir = path.join(root, "site/content/tutorial");
const previousFile = path.join(chaptersDir, "previous.json");
const exampleSrc = path.join(root, "examples/tutorial/src");
const work = path.join(root, ".tmp/tutorial-replay");
const project = path.join(work, "reading-list");

const { runCli } = await import(new URL("../packages/cli/dist/cli.js", import.meta.url).href);

/** Runs one mds command in `cwd`; returns its exit code and output. */
function mds(argv, cwd) {
  let output = "";
  const code = runCli(argv, { cwd, write: (text) => (output += text) });
  return { code, output };
}

function fail(message, output = "") {
  console.error(`\ntutorial replay failed: ${message}`);
  if (output) {
    console.error(output.trimEnd());
  }
  process.exit(1);
}

/** Splits a command line into words, honoring '...' and "..." quotes. */
function words(line) {
  const result = [];
  const pattern = /'([^']*)'|"([^"]*)"|(\S+)/g;
  for (let match = pattern.exec(line); match; match = pattern.exec(line)) {
    result.push(match[1] ?? match[2] ?? match[3]);
  }
  return result;
}

/** The executable steps of a chapter, in order. */
function steps(source) {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const result = [];
  for (let index = 0; index < lines.length; index++) {
    const fence = /^```(\S*)\s*(.*)$/.exec(lines[index]);
    if (!fence) {
      continue;
    }
    const body = [];
    for (index++; index < lines.length && lines[index] !== "```"; index++) {
      body.push(lines[index]);
    }
    const [, kind, info] = fence;
    if (kind === "mds" || kind === "file" || kind === "delete") {
      result.push({ kind, path: info.trim(), body });
    }
  }
  return result;
}

function listFiles(directory, base = directory) {
  if (!existsSync(directory)) {
    return [];
  }
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(full, base) : [path.relative(base, full).split(path.sep).join("/")];
  });
}

const read = (file) => readFileSync(file, "utf8").replace(/\r\n?/g, "\n");

// ---- replay --------------------------------------------------------------------------

rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const created = mds(["project", "create", "reading-list"], work);
if (created.code !== 0) {
  fail("mds project create reading-list", created.output);
}

const previous = {};
const chapters = readdirSync(chaptersDir).filter((file) => /^\d+-[\w-]+\.md$/.test(file)).sort();
for (const file of chapters) {
  const slug = file.replace(/^\d+-|\.md$/g, "");
  console.log(`chapter ${slug}`);
  for (const step of steps(read(path.join(chaptersDir, file)))) {
    if (step.kind === "mds") {
      for (const line of step.body) {
        if (!line.trim()) {
          continue;
        }
        const argv = words(line.trim());
        if (argv[0] !== "npx" || argv[1] !== "mds") {
          fail(`${file}: an mds block may only contain 'npx mds ...' lines, found: ${line}`);
        }
        const result = mds(argv.slice(2), project);
        // Exit code 1 means the command worked but left problems for a later step
        // (for example a page waiting for its repair); 2 and 70 mean it failed.
        if (result.code !== 0 && result.code !== 1) {
          fail(`${file}: ${line} exited with ${result.code}`, result.output);
        }
        console.log(`  ${line.trim()}${result.code === 1 ? "   (left problems for a later step)" : ""}`);
      }
    } else if (step.kind === "file") {
      const target = path.join(project, step.path);
      const key = `${slug}/${step.path}`;
      if (key in previous) {
        fail(`${file}: writes ${step.path} twice; split the chapter or merge the blocks`);
      }
      previous[key] = existsSync(target) ? read(target) : null;
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, `${step.body.join("\n")}\n`);
      console.log(`  write ${step.path}`);
    } else {
      for (const line of step.body.map((text) => text.trim()).filter(Boolean)) {
        const target = path.join(project, line);
        if (!existsSync(target)) {
          fail(`${file}: cannot delete ${line}: it does not exist`);
        }
        rmSync(target);
        console.log(`  delete ${line}`);
      }
    }
  }
  const verify = mds(["verify"], project);
  if (verify.code !== 0) {
    fail(`mds verify fails at the end of ${file}`, verify.output);
  }
  console.log("  mds verify: PASS");
}

// ---- compare or update ---------------------------------------------------------------

const previousJson = `${JSON.stringify(Object.fromEntries(Object.entries(previous).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`;
const replayed = path.join(project, "src");
if (update) {
  rmSync(exampleSrc, { recursive: true, force: true });
  for (const file of listFiles(replayed)) {
    const target = path.join(exampleSrc, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, read(path.join(replayed, file)));
  }
  writeFileSync(previousFile, previousJson);
  console.log(`\nupdated examples/tutorial/src and ${path.relative(root, previousFile)}`);
} else {
  const problems = [];
  const expected = listFiles(replayed);
  const actual = listFiles(exampleSrc);
  for (const file of expected) {
    if (!actual.includes(file)) {
      problems.push(`examples/tutorial/src/${file} is missing`);
    } else if (read(path.join(replayed, file)) !== read(path.join(exampleSrc, file))) {
      problems.push(`examples/tutorial/src/${file} differs from the tutorial`);
    }
  }
  for (const file of actual.filter((file) => !expected.includes(file))) {
    problems.push(`examples/tutorial/src/${file} is not produced by the tutorial`);
  }
  if (!existsSync(previousFile) || read(previousFile) !== previousJson) {
    problems.push(`${path.relative(root, previousFile)} is out of date`);
  }
  if (problems.length) {
    fail(`${problems.join("\n")}\nRun: npm run tutorial:check -- --update`);
  }
  console.log("\nexamples/tutorial matches the tutorial");
}
if (!keep) {
  rmSync(work, { recursive: true, force: true });
}
