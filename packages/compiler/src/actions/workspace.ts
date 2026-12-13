import type { CommandErrorCode } from "@midasjs/core/internal";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

/** One file an action creates, modifies, or deletes. Paths are root-relative with `/` separators. */
export interface FileChange {
  readonly file: string;
  readonly kind: "create" | "modify" | "delete";
  /** Content before the change (`null` for new files). */
  readonly before: string | null;
  /** Content after the change (`""` for deleted files). */
  readonly after: string;
  /** What changed in this file, in architectural terms. */
  readonly descriptions: readonly string[];
}

/** The complete, not-yet-applied result of an action. */
export interface ActionPlan {
  /** One line describing the whole action. */
  readonly summary: string;
  readonly changes: readonly FileChange[];
  /** Entities the action created or modified (for targeted verification). */
  readonly entities: readonly string[];
}

/** An expected action failure with a stable code and suggested next commands. */
export class ActionError extends Error {
  override readonly name = "ActionError";
  constructor(
    readonly code: CommandErrorCode,
    message: string,
    readonly details: Readonly<Record<string, unknown>> = {},
    readonly next: readonly string[] = [],
  ) {
    super(message);
  }
}

interface PendingFile {
  readonly before: string | null;
  text: string;
  deleted: boolean;
  readonly descriptions: string[];
}

/**
 * An in-memory overlay of the project's files. Actions read and edit files
 * here; nothing touches disk until `applyPlan`. Several edits to one file
 * compose, so one action (or several repairs) yields a single plan.
 */
export class Workspace {
  private readonly files = new Map<string, PendingFile>();
  readonly entities = new Set<string>();

  constructor(readonly root: string) {}

  absolute(file: string): string {
    return path.resolve(this.root, file);
  }

  relative(absoluteFile: string): string {
    return path.relative(this.root, absoluteFile).split(path.sep).join("/");
  }

  exists(file: string): boolean {
    const pending = this.files.get(file);
    return pending ? !pending.deleted : existsSync(this.absolute(file));
  }

  read(file: string): string {
    const pending = this.files.get(file);
    if (pending && !pending.deleted) {
      return pending.text;
    }
    if (pending) {
      throw new ActionError("FILE_NOT_FOUND", `'${file}' is deleted by this action.`, { file });
    }
    try {
      return readFileSync(this.absolute(file), "utf8");
    } catch {
      throw new ActionError("FILE_NOT_FOUND", `Cannot read '${file}'.`, { file });
    }
  }

  create(file: string, text: string, description: string): void {
    if (this.exists(file)) {
      throw new ActionError("FILE_EXISTS", `'${file}' already exists; actions never overwrite files.`, { file });
    }
    const pending = this.files.get(file);
    if (pending) {
      // Re-creating a file this action deleted: a modification of the original.
      pending.text = text;
      pending.deleted = false;
      pending.descriptions.push(description);
      return;
    }
    this.files.set(file, { before: null, text, deleted: false, descriptions: [description] });
  }

  /** Deletes a file. */
  delete(file: string, description: string): void {
    const before = this.read(file);
    const pending = this.files.get(file);
    if (pending) {
      if (pending.before === null) {
        this.files.delete(file);
        return;
      }
      pending.deleted = true;
      pending.descriptions.push(description);
      return;
    }
    this.files.set(file, { before, text: "", deleted: true, descriptions: [description] });
  }

  /** Moves a file (a delete plus a create; `text` defaults to the current content). */
  move(from: string, to: string, description: string, text = this.read(from)): void {
    this.delete(from, description);
    this.create(to, text, description);
  }

  /** Replaces a file's text. Unchanged text records nothing. */
  update(file: string, text: string, description: string): void {
    const pending = this.files.get(file);
    if (pending) {
      if (pending.text !== text) {
        pending.text = text;
        pending.descriptions.push(description);
      }
      return;
    }
    const before = this.read(file);
    if (before !== text) {
      this.files.set(file, { before, text, deleted: false, descriptions: [description] });
    }
  }

  plan(summary: string): ActionPlan {
    const changes = [...this.files].map(([file, pending]): FileChange => ({
      file,
      kind: pending.deleted ? "delete" : pending.before === null ? "create" : "modify",
      before: pending.before,
      after: pending.deleted ? "" : pending.text,
      descriptions: pending.descriptions,
    }));
    return { summary, changes, entities: [...this.entities] };
  }
}

/** Writes a plan to disk. Creates directories as needed. */
export function applyPlan(root: string, plan: ActionPlan): void {
  for (const change of plan.changes) {
    const file = path.resolve(root, change.file);
    if (change.kind === "create" && existsSync(file)) {
      throw new ActionError("FILE_EXISTS", `'${change.file}' was created by something else since the plan was made.`, { file: change.file });
    }
    if ((change.kind === "modify" || change.kind === "delete") && (!existsSync(file) || readFileSync(file, "utf8") !== change.before)) {
      throw new ActionError("FILE_CHANGED", `'${change.file}' changed since the plan was made; run the action again.`, { file: change.file });
    }
  }
  for (const change of plan.changes) {
    const file = path.resolve(root, change.file);
    if (change.kind === "delete") {
      rmSync(file);
      continue;
    }
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, change.after);
  }
}

/** A unified diff of one change, with two lines of context. */
export function unifiedDiff(change: FileChange): string {
  const before = change.before === null ? [] : change.before.split("\n");
  const after = change.kind === "delete" ? [] : change.after.split("\n");
  const header = [`--- ${change.before === null ? "/dev/null" : `a/${change.file}`}`, `+++ ${change.kind === "delete" ? "/dev/null" : `b/${change.file}`}`];

  // Longest common subsequence over lines (files edited by actions are small).
  const n = before.length;
  const m = after.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] = before[i] === after[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  type Line = { readonly kind: " " | "-" | "+"; readonly text: string; readonly a: number; readonly b: number };
  const lines: Line[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && before[i] === after[j]) {
      lines.push({ kind: " ", text: before[i]!, a: i++, b: j++ });
    } else if (i < n && (j >= m || lcs[i + 1]![j]! >= lcs[i]![j + 1]!)) {
      lines.push({ kind: "-", text: before[i]!, a: i++, b: j });
    } else {
      lines.push({ kind: "+", text: after[j]!, a: i, b: j++ });
    }
  }

  const context = 2;
  const hunks: string[] = [];
  let index = 0;
  while (index < lines.length) {
    if (lines[index]!.kind === " ") {
      index++;
      continue;
    }
    let start = Math.max(0, index - context);
    let end = index;
    while (end < lines.length) {
      let next = end;
      while (next < lines.length && lines[next]!.kind === " ") {
        next++;
      }
      if (next >= lines.length || next - end > context * 2) {
        break;
      }
      end = next;
      while (end < lines.length && lines[end]!.kind !== " ") {
        end++;
      }
    }
    end = Math.min(lines.length, end + context);
    const slice = lines.slice(start, end);
    const aStart = slice[0]!.a + 1;
    const bStart = slice[0]!.b + 1;
    const aCount = slice.filter((line) => line.kind !== "+").length;
    const bCount = slice.filter((line) => line.kind !== "-").length;
    hunks.push(`@@ -${aCount ? aStart : 0},${aCount} +${bStart},${bCount} @@`);
    hunks.push(...slice.map((line) => `${line.kind}${line.text}`));
    index = end;
    start = end;
  }
  return [...header, ...hunks].join("\n");
}
