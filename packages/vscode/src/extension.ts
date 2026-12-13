import * as path from "node:path";
import { commands, workspace, type ExtensionContext } from "vscode";
import { LanguageClient, TransportKind, type LanguageClientOptions, type ServerOptions } from "vscode-languageclient/node";

// Starts the Midas language server (bundled next to this file) for HTML files.
// The server decides which files are Midas views or partials and leaves other
// HTML alone; VS Code's own HTML support keeps working alongside it.

let client: LanguageClient | undefined;

export async function activate(context: ExtensionContext): Promise<void> {
  const module = context.asAbsolutePath(path.join("dist", "server.cjs"));
  const serverOptions: ServerOptions = {
    run: { module, transport: TransportKind.ipc },
    debug: { module, transport: TransportKind.ipc, options: { execArgv: ["--nolazy", "--inspect=6009"] } },
  };
  const clientOptions: LanguageClientOptions = {
    documentSelector: [{ scheme: "file", language: "html" }],
    synchronize: {
      // Views depend on their classes, modules, and the project config: re-check when those change.
      fileEvents: workspace.createFileSystemWatcher("**/{*.ts,*.html,*.css,tsconfig.json,midas.config.json}"),
    },
  };
  client = new LanguageClient("midas", "Midas.js", serverOptions, clientOptions);
  context.subscriptions.push(
    commands.registerCommand("midas.restartServer", async () => {
      await client?.restart();
    }),
  );
  await client.start();
}

export async function deactivate(): Promise<void> {
  await client?.stop();
  client = undefined;
}
