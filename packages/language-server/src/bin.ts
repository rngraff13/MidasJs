#!/usr/bin/env node
import { createConnection, ProposedFeatures } from "vscode-languageserver/node";
import { startServer } from "./server.js";

// Usage: midas-language-server --stdio (or --node-ipc, --socket=<port>).
startServer(createConnection(ProposedFeatures.all));
