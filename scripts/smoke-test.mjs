#!/usr/bin/env node
// Release smoke test: installs the packed packages into a fresh project outside
// the workspace (no workspace links) and checks that it tests, verifies, builds,
// renders static pages with an island, and that the language server reports
// template errors.
//
//   npm run smoke              uses the network for third-party dependencies
//   npm run smoke -- --offline uses only the npm cache
//   npm run smoke -- --keep    keeps the temporary directory for inspection
import { execFileSync, spawn } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const offline = process.argv.includes("--offline");
const keep = process.argv.includes("--keep");
const packages = ["core", "compiler", "cli", "language-server", "create-midas"];
const work = mkdtempSync(path.join(os.tmpdir(), "midas-smoke-"));
const isWindows = process.platform === "win32";

function run(command, args, cwd) {
  console.log(`\n$ ${[command, ...args].join(" ")}   (${path.relative(work, cwd) || "."})`);
  return execFileSync(command, args, { cwd, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8", shell: isWindows });
}

function check(condition, message) {
  if (!condition) {
    throw new Error(`smoke test failed: ${message}`);
  }
  console.log(`ok - ${message}`);
}

/**
 * Starts the installed language server over stdio, opens `file` with `extra`
 * appended (unsaved), and returns the first non-empty diagnostics for it.
 */
function languageServerDiagnostics(project, file, extra) {
  const bin = path.join(project, "node_modules/@midasjs/language-server/dist/bin.js");
  const server = spawn(process.execPath, [bin, "--stdio"], { stdio: ["pipe", "pipe", "inherit"] });
  const send = (message) => {
    const body = JSON.stringify({ jsonrpc: "2.0", ...message });
    server.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  };
  const uri = pathToFileURL(path.join(project, file)).href;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      server.kill();
      reject(new Error("smoke test failed: the language server published no diagnostics within 60 seconds"));
    }, 60_000);
    let buffer = Buffer.alloc(0);
    server.stdout.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        const header = buffer.indexOf("\r\n\r\n");
        const length = Number(/Content-Length: (\d+)/.exec(buffer.subarray(0, header).toString())?.[1]);
        if (header < 0 || buffer.length < header + 4 + length) {
          return;
        }
        const message = JSON.parse(buffer.subarray(header + 4, header + 4 + length).toString());
        buffer = buffer.subarray(header + 4 + length);
        if (message.id === 1) {
          send({ method: "initialized", params: {} });
          const text = readFileSync(path.join(project, file), "utf8") + extra;
          send({ method: "textDocument/didOpen", params: { textDocument: { uri, languageId: "html", version: 1, text } } });
        } else if (message.method === "textDocument/publishDiagnostics" && message.params.diagnostics.length > 0) {
          clearTimeout(timer);
          server.kill();
          resolve(message.params.diagnostics);
        }
      }
    });
    send({ id: 1, method: "initialize", params: { processId: process.pid, rootUri: pathToFileURL(project).href, capabilities: {} } });
  });
}

try {
  const tarballs = path.join(work, "tarballs");
  mkdirSync(tarballs);
  run("npm", ["pack", ...packages.flatMap((name) => ["-w", `packages/${name}`]), "--pack-destination", tarballs], root);
  const version = JSON.parse(readFileSync(path.join(root, "packages/core/package.json"), "utf8")).version;
  const tarball = (name) => `file:${path.join(tarballs, `${name.replace("@", "").replace("/", "-")}-${version}.tgz`).split(path.sep).join("/")}`;

  run("node", [path.join(root, "packages/create-midas/dist/bin.js"), "smoke-site", "--template", "site"], work);
  const project = path.join(work, "smoke-site");
  const manifest = JSON.parse(readFileSync(path.join(project, "package.json"), "utf8"));
  const local = {
    "@midasjs/core": tarball("@midasjs/core"),
    "@midasjs/compiler": tarball("@midasjs/compiler"),
    "@midasjs/cli": tarball("@midasjs/cli"),
    "@midasjs/language-server": tarball("@midasjs/language-server"),
  };
  manifest.dependencies["@midasjs/core"] = local["@midasjs/core"];
  manifest.devDependencies["@midasjs/compiler"] = local["@midasjs/compiler"];
  manifest.devDependencies["@midasjs/cli"] = local["@midasjs/cli"];
  manifest.devDependencies["@midasjs/language-server"] = local["@midasjs/language-server"];
  manifest.devDependencies["create-midas"] = tarball("create-midas");
  manifest.overrides = local;
  writeFileSync(path.join(project, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  run("npm", ["install", "--no-audit", "--no-fund", ...(offline ? ["--offline"] : [])], project);
  check(
    packages.every((name) => !lstatSync(path.join(project, "node_modules", name === "create-midas" ? name : `@midasjs/${name}`)).isSymbolicLink()),
    "packages are installed from the tarballs, not linked to the workspace",
  );

  run("npm", ["test"], project);
  check(true, "template tests pass");
  check(run("npx", ["mds", "verify"], project).includes("PASS: 0 errors"), "mds verify passes");
  check(run("npx", ["mds", "guide"], project).includes("Project: root module AppModule"), "mds guide reads the project");
  check(run("npx", ["mds", "docs", "show", "essentials"], project).startsWith("# Essentials"), "mds docs serves the bundled documentation");
  check(!existsSync(path.join(root, "packages/cli/docs")), "packing leaves no bundled docs in the repository");

  run("npx", ["mds", "component", "create", "LikeButton", "--module", "App"], project);
  writeFileSync(path.join(project, "src/like-button.component.html"), '<button (click)="count = count + 1">Likes: {{ count }}</button>\n');
  const component = path.join(project, "src/like-button.component.ts");
  writeFileSync(component, readFileSync(component, "utf8").replace("export class LikeButtonComponent {}", "export class LikeButtonComponent {\n  count = 0;\n}"));
  writeFileSync(path.join(project, "src/about.page.html"), `${readFileSync(path.join(project, "src/about.page.html"), "utf8")}<like-button island></like-button>\n`);
  check(run("npx", ["mds", "verify"], project).includes("PASS: 0 errors"), "mds actions leave the project valid");

  const build = run("npm", ["run", "build"], project);
  check(/rendered 3 static page\(s\), 1 with islands/.test(build), "static pages and an island are rendered");
  const about = readFileSync(path.join(project, "dist/about/index.html"), "utf8");
  check(about.includes('<like-button data-midas-island="">'), "island markup is in the static HTML");
  check(/<script type="module" src="\/assets\/islands-0-[^"]+\.js">/.test(about), "the page loads only its island bundle");
  check(existsSync(path.join(project, "dist/sitemap.xml")), "sitemap.xml is written");
  check(run("npx", ["create-midas", "--help"], project).includes("npm create midas@next"), "create-midas runs from its package");

  const diagnostics = await languageServerDiagnostics(project, "src/about.page.html", "{{ notAMember }}\n");
  check(
    diagnostics.some((diagnostic) => diagnostic.code === "TEMPLATE_TYPE" && diagnostic.message.includes("notAMember")),
    "the language server reports a template error in unsaved text",
  );

  console.log("\nSmoke test passed.");
} finally {
  if (keep) {
    console.log(`\nKept ${work}`);
  } else {
    rmSync(work, { recursive: true, force: true });
  }
}
