// The language server over stdio, as an editor runs it, against a copy of the tutorial app.
import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMessageConnection, StreamMessageReader, StreamMessageWriter, type MessageConnection } from "vscode-jsonrpc/node";

const tutorial = fileURLToPath(new URL("../../../examples/tutorial/", import.meta.url));
const work = fileURLToPath(new URL("./.tmp-server/", import.meta.url));
const project = path.join(work, "app");
const bin = fileURLToPath(new URL("../dist/bin.js", import.meta.url));
const listFile = path.join(project, "src/books/book-list.page.html");
const listUri = pathToFileURL(listFile).href;

interface PublishedDiagnostics {
  uri: string;
  diagnostics: Array<{ code: string; message: string; source: string; range: { start: { line: number; character: number } } }>;
}

let server: ChildProcess;
let connection: MessageConnection;
const published: PublishedDiagnostics[] = [];

/** Resolves with the next diagnostics published for `uri` that satisfy `test`. */
function diagnosticsFor(uri: string, test: (diagnostics: PublishedDiagnostics) => boolean): Promise<PublishedDiagnostics> {
  const matches = (candidate: PublishedDiagnostics) => decodeURIComponent(candidate.uri).toLowerCase() === decodeURIComponent(uri).toLowerCase() && test(candidate);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No matching diagnostics for ${uri}: ${JSON.stringify(published.slice(-3))}`)), 30_000);
    const check = setInterval(() => {
      const found = published.find(matches);
      if (found) {
        clearTimeout(timer);
        clearInterval(check);
        published.splice(published.indexOf(found), 1);
        resolve(found);
      }
    }, 20);
  });
}

beforeAll(async () => {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  cpSync(tutorial, project, { recursive: true, filter: (source) => !/[\\/](node_modules|dist|\.midas)([\\/]|$)/.test(source) });
  server = spawn(process.execPath, [bin, "--stdio"], { stdio: ["pipe", "pipe", "inherit"] });
  connection = createMessageConnection(new StreamMessageReader(server.stdout!), new StreamMessageWriter(server.stdin!));
  connection.onNotification("textDocument/publishDiagnostics", (params: PublishedDiagnostics) => {
    published.push(params);
  });
  connection.listen();
  const initialized = (await connection.sendRequest("initialize", { processId: process.pid, rootUri: pathToFileURL(project).href, capabilities: {} })) as {
    capabilities: Record<string, unknown>;
  };
  expect(initialized.capabilities).toMatchObject({ hoverProvider: true, definitionProvider: true, completionProvider: expect.any(Object) });
  await connection.sendNotification("initialized", {});
}, 60_000);

afterAll(async () => {
  await connection?.sendRequest("shutdown").catch(() => undefined);
  connection?.dispose();
  server?.kill();
  rmSync(work, { recursive: true, force: true });
});

const text = () => readFileSync(listFile, "utf8");

describe("language server", () => {
  it("publishes diagnostics as the template changes", async () => {
    const broken = text().replace("{{ option }}", "{{ optoin }}");
    await connection.sendNotification("textDocument/didOpen", { textDocument: { uri: listUri, languageId: "html", version: 1, text: broken } });
    const report = await diagnosticsFor(listUri, (candidate) => candidate.diagnostics.length > 0);
    expect(report.diagnostics).toEqual([
      expect.objectContaining({ code: "TEMPLATE_TYPE", source: "midas", message: "Property 'optoin' does not exist on type 'BookListPage'.", range: expect.objectContaining({ start: { line: 10, character: 73 } }) }),
    ]);

    await connection.sendNotification("textDocument/didChange", { textDocument: { uri: listUri, version: 2 }, contentChanges: [{ text: text() }] });
    await diagnosticsFor(listUri, (candidate) => candidate.diagnostics.length === 0);
  }, 60_000);

  it("answers completions, hovers, and definitions", async () => {
    const source = text().replace('[book]="book"', '[book]="book."');
    await connection.sendNotification("textDocument/didChange", { textDocument: { uri: listUri, version: 3 }, contentChanges: [{ text: source }] });
    const lines = source.split("\n");
    const line = lines.findIndex((candidate) => candidate.includes('[book]="book.'));
    const character = lines[line]!.indexOf('[book]="book.') + '[book]="book.'.length;

    const completions = (await connection.sendRequest("textDocument/completion", { textDocument: { uri: listUri }, position: { line, character } })) as Array<{
      label: string;
      detail?: string;
      textEdit: { range: { start: { character: number } } };
    }>;
    expect(completions.map((item) => item.label)).toEqual(expect.arrayContaining(["title", "author"]));
    expect(completions.find((item) => item.label === "title")).toMatchObject({ detail: "(property) Book.title: string", textEdit: { range: { start: { line, character } } } });

    const filterLine = lines.findIndex((candidate) => candidate.includes("filter === option"));
    const filterCharacter = lines[filterLine]!.indexOf("filter === option") + 2;
    const hover = (await connection.sendRequest("textDocument/hover", { textDocument: { uri: listUri }, position: { line: filterLine, character: filterCharacter } })) as {
      contents: { value: string };
    };
    expect(hover.contents.value).toContain("BookListPage.filter");

    const definitions = (await connection.sendRequest("textDocument/definition", { textDocument: { uri: listUri }, position: { line: filterLine, character: filterCharacter } })) as Array<{
      uri: string;
      range: { start: { line: number } };
    }>;
    expect(definitions).toHaveLength(1);
    expect(fileURLToPath(definitions[0]!.uri).toLowerCase()).toBe(path.join(project, "src/books/book-list.page.ts").toLowerCase());
    expect(definitions[0]!.range.start.line).toBe(7);
  }, 60_000);
});
