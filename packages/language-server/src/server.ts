import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as bundled from "@midasjs/compiler";
import type { CompletionKind, Diagnostic, TemplateCompletion, TemplateEditor } from "@midasjs/compiler";
import {
  CompletionItemKind,
  DiagnosticSeverity,
  InsertTextFormat,
  MarkupKind,
  TextDocuments,
  TextDocumentSyncKind,
  type CompletionItem,
  type Connection,
  type Diagnostic as LspDiagnostic,
  type Location,
  type Position,
} from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";

// The Midas language server: an LSP front end for the compiler's TemplateEditor.
// One editor per Midas project (the nearest folder with a tsconfig.json and a
// dependency on @midasjs/core). It uses the project's own @midasjs/compiler
// when installed, so the editor reports what that project's `mds verify`
// reports, and falls back to the compiler it ships with.

/** How long to wait after the last change before analyzing again. */
const DEBOUNCE_MS = 250;
const ERROR_CODES_URL = "https://rngraff13.github.io/MidasJs/reference/error-codes";

interface CompilerApi {
  readonly TemplateEditor: new (root: string) => TemplateEditor;
}

interface Project {
  readonly root: string;
  readonly editor: TemplateEditor;
  /** Files with diagnostics last time, so they can be cleared. */
  published: Set<string>;
  timer: NodeJS.Timeout | null;
}

const COMPLETION_KINDS: Record<CompletionKind, CompletionItemKind> = {
  component: CompletionItemKind.Class,
  partial: CompletionItemKind.Snippet,
  element: CompletionItemKind.Keyword,
  input: CompletionItemKind.Property,
  output: CompletionItemKind.Event,
  "two-way": CompletionItemKind.Property,
  attribute: CompletionItemKind.Keyword,
  event: CompletionItemKind.Event,
  property: CompletionItemKind.Property,
  method: CompletionItemKind.Method,
  local: CompletionItemKind.Variable,
  pipe: CompletionItemKind.Function,
};

export interface ServerOptions {
  /** Delay before re-analyzing after a change, in milliseconds. */
  readonly debounce?: number;
}

/** Serves Midas template features on `connection`. */
export function startServer(connection: Connection, options: ServerOptions = {}): void {
  const documents = new TextDocuments(TextDocument);
  const projects = new Map<string, Promise<Project | null>>();
  const debounce = options.debounce ?? DEBOUNCE_MS;

  const log = (error: unknown) => connection.console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));

  /** The project a file belongs to, created on first use. */
  const projectFor = (file: string): Promise<Project | null> => {
    const root = findRoot(file);
    if (!root) {
      return Promise.resolve(null);
    }
    let project = projects.get(root);
    if (!project) {
      project = loadCompiler(root)
        .then((compiler): Project => ({ root, editor: new compiler.TemplateEditor(root), published: new Set(), timer: null }))
        .catch((error: unknown) => {
          log(error);
          return null;
        });
      projects.set(root, project);
    }
    return project;
  };

  const textOf = (file: string): string => {
    const open = documents.all().find((document) => pathOf(document.uri) === file);
    if (open) {
      return open.getText();
    }
    try {
      return readFileSync(file, "utf8");
    } catch {
      return "";
    }
  };

  const uriOf = (file: string): string => documents.all().find((document) => pathOf(document.uri) === file)?.uri ?? pathToFileURL(file).href;

  const publish = (project: Project) => {
    let byFile: Map<string, Diagnostic[]>;
    try {
      byFile = project.editor.diagnostics();
    } catch (error) {
      log(error);
      return;
    }
    const files = new Set([...project.published, ...[...byFile.keys()].map(normalize)]);
    for (const file of files) {
      const diagnostics = byFile.get(file) ?? byFile.get(path.resolve(file)) ?? [];
      const text = diagnostics.length ? textOf(file) : "";
      void connection.sendDiagnostics({ uri: uriOf(file), diagnostics: diagnostics.map((diagnostic) => toLspDiagnostic(diagnostic, text)) });
    }
    project.published = new Set([...byFile.keys()].map(normalize));
  };

  const schedule = (project: Project) => {
    if (project.timer) {
      clearTimeout(project.timer);
    }
    project.timer = setTimeout(() => {
      project.timer = null;
      publish(project);
    }, debounce);
  };

  const sync = async (uri: string, text: string | null) => {
    const file = pathOf(uri);
    const project = await projectFor(file);
    if (project) {
      project.editor.setText(file, text);
      schedule(project);
    }
  };

  connection.onInitialize(() => ({
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
      completionProvider: { triggerCharacters: ["<", ".", "[", "(", "*", "|"] },
      hoverProvider: true,
      definitionProvider: true,
    },
    serverInfo: { name: "midas-language-server" },
  }));

  documents.onDidOpen((event) => void sync(event.document.uri, event.document.getText()));
  documents.onDidChangeContent((event) => void sync(event.document.uri, event.document.getText()));
  documents.onDidClose((event) => void sync(event.document.uri, null));

  connection.onDidChangeWatchedFiles(async (event) => {
    const changed = new Set<Project>();
    for (const change of event.changes) {
      const file = pathOf(change.uri);
      for (const pending of projects.values()) {
        const project = await pending;
        if (project && isInside(project.root, file)) {
          changed.add(project);
        }
      }
    }
    for (const project of changed) {
      project.editor.invalidate();
      schedule(project);
    }
  });

  /** Runs a request against the file's project, with the document's offset. */
  const withEditor = async <T>(uri: string, position: Position, fallback: T, run: (editor: TemplateEditor, file: string, offset: number, document: TextDocument) => T): Promise<T> => {
    const document = documents.get(uri);
    const file = pathOf(uri);
    const project = await projectFor(file);
    if (!document || !project) {
      return fallback;
    }
    try {
      project.editor.setText(file, document.getText());
      return run(project.editor, file, document.offsetAt(position), document);
    } catch (error) {
      log(error);
      return fallback;
    }
  };

  connection.onCompletion((params) =>
    withEditor(params.textDocument.uri, params.position, [] as CompletionItem[], (editor, file, offset, document) =>
      editor.completions(file, offset).map((completion) => toCompletionItem(completion, document)),
    ),
  );

  connection.onHover((params) =>
    withEditor(params.textDocument.uri, params.position, null, (editor, file, offset, document) => {
      const hover = editor.hover(file, offset);
      return hover
        ? { contents: { kind: MarkupKind.Markdown, value: hover.markdown }, range: { start: document.positionAt(hover.start), end: document.positionAt(hover.end) } }
        : null;
    }),
  );

  connection.onDefinition((params) =>
    withEditor(params.textDocument.uri, params.position, [] as Location[], (editor, file, offset) =>
      editor.definition(file, offset).map((location) => {
        const at = { line: location.line - 1, character: location.column - 1 };
        return { uri: uriOf(normalize(location.file)), range: { start: at, end: at } };
      }),
    ),
  );

  connection.onShutdown(async () => {
    for (const pending of projects.values()) {
      (await pending)?.editor.dispose();
    }
  });

  documents.listen(connection);
  connection.listen();
}

function toCompletionItem(completion: TemplateCompletion, document: TextDocument): CompletionItem {
  return {
    label: completion.label,
    kind: COMPLETION_KINDS[completion.kind],
    ...(completion.detail ? { detail: completion.detail } : {}),
    ...(completion.documentation ? { documentation: { kind: MarkupKind.Markdown, value: completion.documentation } } : {}),
    sortText: completion.sortText,
    insertTextFormat: completion.snippet ? InsertTextFormat.Snippet : InsertTextFormat.PlainText,
    textEdit: {
      range: { start: document.positionAt(completion.start), end: document.positionAt(completion.end) },
      newText: completion.insertText,
    },
  };
}

function toLspDiagnostic(diagnostic: Diagnostic, text: string): LspDiagnostic {
  const line = Math.max(0, (diagnostic.location?.line ?? 1) - 1);
  const character = Math.max(0, (diagnostic.location?.column ?? 1) - 1);
  // Diagnostics have a start; underline the word there.
  const lineText = text.split("\n")[line] ?? "";
  const word = /^[\w$.:-]+/.exec(lineText.slice(character))?.[0].length ?? 0;
  return {
    range: { start: { line, character }, end: { line, character: character + Math.max(1, word) } },
    severity: diagnostic.severity === "warning" ? DiagnosticSeverity.Warning : DiagnosticSeverity.Error,
    code: diagnostic.code,
    codeDescription: { href: `${ERROR_CODES_URL}#${diagnostic.code.toLowerCase().replace(/_/g, "-")}` },
    source: "midas",
    message: diagnostic.message,
  };
}

/** The nearest folder above `file` that is a Midas project. */
export function findRoot(file: string): string | null {
  for (let directory = path.dirname(file); ; directory = path.dirname(directory)) {
    if (existsSync(path.join(directory, "tsconfig.json")) && isMidasProject(directory)) {
      return normalize(directory);
    }
    if (path.dirname(directory) === directory) {
      return null;
    }
  }
}

function isMidasProject(directory: string): boolean {
  if (existsSync(path.join(directory, "midas.config.json"))) {
    return true;
  }
  try {
    const manifest = JSON.parse(readFileSync(path.join(directory, "package.json"), "utf8")) as Record<string, Record<string, string> | undefined>;
    return Boolean(manifest["dependencies"]?.["@midasjs/core"] ?? manifest["devDependencies"]?.["@midasjs/core"]);
  } catch {
    return false;
  }
}

/** The project's own compiler when it has editor support, otherwise the bundled one. */
async function loadCompiler(root: string): Promise<CompilerApi> {
  try {
    const resolved = createRequire(path.join(root, "package.json")).resolve("@midasjs/compiler");
    const compiler = (await import(pathToFileURL(resolved).href)) as Partial<CompilerApi>;
    if (typeof compiler.TemplateEditor === "function") {
      return compiler as CompilerApi;
    }
  } catch {
    // Not installed in the project: use the bundled compiler.
  }
  return bundled;
}

function pathOf(uri: string): string {
  return normalize(fileURLToPath(uri));
}

/** One spelling per file: Windows drive letters in lower case. */
function normalize(file: string): string {
  const resolved = path.resolve(file);
  return process.platform === "win32" ? resolved.replace(/^[A-Z]:/, (drive) => drive.toLowerCase()) : resolved;
}

function isInside(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}
