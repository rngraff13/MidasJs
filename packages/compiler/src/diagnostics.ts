import type { DiagnosticCode } from "@midasjs/core/internal";
/** A 1-based position in a source file. `file` is project-relative in the semantic model. */
export interface SourceLocation {
  readonly file: string;
  readonly line: number;
  readonly column: number;
}

export type Severity = "error" | "warning";

export interface Diagnostic {
  /** Stable, machine-readable code, e.g. `SERVICE_NOT_REGISTERED`. */
  readonly code: DiagnosticCode;
  readonly severity: Severity;
  readonly message: string;
  readonly location?: SourceLocation;
  /** Entity the diagnostic concerns, e.g. `component:CounterComponent`. */
  readonly entity?: string;
  /** Structured facts about the problem (names, entity ids), for tools such as repairs. */
  readonly data?: Readonly<Record<string, string>>;
}

/** Thrown by the build step when a file cannot be compiled. */
export class CompileError extends Error {
  override readonly name = "CompileError";

  constructor(readonly diagnostics: readonly Diagnostic[]) {
    super(diagnostics.map(formatDiagnostic).join("\n"));
  }
}

export function formatDiagnostic(diagnostic: Diagnostic): string {
  const where = diagnostic.location
    ? `${diagnostic.location.file}:${diagnostic.location.line}:${diagnostic.location.column} `
    : "";
  return `${where}${diagnostic.severity} ${diagnostic.code}: ${diagnostic.message}`;
}
