import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ANALYZER_REVISION, analyzeProject, hashContent, readProjectConfig, relativePath } from "./analyzer.js";
import type { SemanticModel } from "./schema.js";
import { CONFIG_FILE } from "./rules.js";
import { discoverTestFiles } from "./tests.js";

/** Location of the persisted semantic index, relative to the project root. */
export const INDEX_PATH = ".midas/index.json";

export type IndexState = "fresh" | "stale" | "missing";

export interface IndexStatus {
  readonly state: IndexState;
  readonly changed: readonly string[];
  readonly added: readonly string[];
  readonly removed: readonly string[];
}

export function readIndex(root: string): SemanticModel | null {
  try {
    const model = JSON.parse(readFileSync(path.join(root, INDEX_PATH), "utf8")) as SemanticModel;
    // An index from another analyzer revision may lack facts this one records: treat it as missing.
    return model.schemaVersion === 1 && model.analyzer === ANALYZER_REVISION ? model : null;
  } catch {
    return null;
  }
}

export function writeIndex(root: string, model: SemanticModel): void {
  const file = path.join(root, INDEX_PATH);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(model, null, 2)}\n`);
}

function readText(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
}

/**
 * Compares the index against current source. Hashes cover every source file
 * the tsconfig includes, every view file, and tsconfig.json itself.
 */
export function indexStatus(root: string, model: SemanticModel | null): IndexStatus {
  if (!model) {
    return { state: "missing", changed: [], added: [], removed: [] };
  }
  const config = readProjectConfig(root);
  const current = new Set(config.sourceFiles.map((file) => relativePath(config.root, file)));
  current.add(relativePath(config.root, config.configFile));
  if (existsSync(path.join(config.root, CONFIG_FILE))) {
    current.add(CONFIG_FILE);
  }
  discoverTestFiles(config.root).forEach((file) => current.add(relativePath(config.root, file)));

  const changed: string[] = [];
  const removed: string[] = [];
  for (const [file, hash] of Object.entries(model.sources)) {
    const content = readText(path.join(config.root, file));
    if (content === undefined) {
      removed.push(file);
    } else if (hashContent(content) !== hash) {
      changed.push(file);
    }
  }
  const added = [...current].filter((file) => !(file in model.sources)).sort();
  const stale = changed.length > 0 || added.length > 0 || removed.length > 0;
  return { state: stale ? "stale" : "fresh", changed, added, removed };
}

export interface LoadedModel {
  readonly model: SemanticModel;
  /** Whether the model was re-analyzed during this load. */
  readonly refreshed: boolean;
  /** Index status before loading. */
  readonly previous: IndexStatus;
}

/** Returns a current model: the persisted index if fresh, otherwise a new analysis (which is persisted). */
export function loadModel(root: string, options: { readonly refresh?: boolean } = {}): LoadedModel {
  const existing = readIndex(root);
  const previous = indexStatus(root, existing);
  if (existing && previous.state === "fresh" && !options.refresh) {
    return { model: existing, refreshed: false, previous };
  }
  const model = analyzeProject({ root });
  writeIndex(root, model);
  return { model, refreshed: true, previous };
}
