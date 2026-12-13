import { createConnection, ProposedFeatures } from "vscode-languageserver/node";
import { startServer } from "@midasjs/language-server";

startServer(createConnection(ProposedFeatures.all));
