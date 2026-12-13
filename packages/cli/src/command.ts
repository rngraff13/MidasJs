import type { CommandErrorCode } from "@midasjs/core/internal";
import type { Diagnostic } from "@midasjs/compiler";

export interface ArgumentSpec {
  readonly name: string;
  readonly description: string;
}

export interface OptionSpec {
  readonly name: string;
  readonly description: string;
  readonly type: "boolean" | "string";
}

export interface CommandContext {
  /** Project root (absolute). */
  readonly root: string;
}

export type ParsedOptions = Readonly<Record<string, string | boolean>>;

export interface CommandResult {
  /** Structured result, returned under `result` in `--json` output. */
  readonly result: unknown;
  /** Human-oriented rendering of the same result. */
  readonly text: string;
  readonly diagnostics?: readonly Diagnostic[];
  /** Suggested follow-up commands. */
  readonly next?: readonly string[];
  /** Non-zero when the command ran but found problems (e.g. `verify`). */
  readonly exitCode?: number;
}

/**
 * One AUI operation. The registry of these specs is the single source for
 * argument parsing, `mds capabilities`, `mds describe`, and help text.
 */
export interface CommandSpec {
  /** `entity.operation`, or a single word for top-level commands. */
  readonly id: string;
  readonly summary: string;
  readonly arguments: readonly ArgumentSpec[];
  readonly options: readonly OptionSpec[];
  /** Shape of `result` in `--json` output. */
  readonly output: string;
  readonly sideEffects: string;
  readonly related: readonly string[];
  run(context: CommandContext, args: readonly string[], options: ParsedOptions): CommandResult;
}

/** An expected failure with a stable code, rendered as `{ ok: false, error }`. */
export class CommandError extends Error {
  constructor(
    readonly code: CommandErrorCode,
    message: string,
    readonly details: Readonly<Record<string, unknown>> = {},
    readonly next: readonly string[] = [],
  ) {
    super(message);
  }
}

/** `component.inspect` -> `mds component inspect`. */
export function usage(spec: CommandSpec): string {
  const words = spec.id.split(".");
  const args = spec.arguments.map((argument) => `<${argument.name}>`);
  const options = spec.options.map((option) => (option.type === "boolean" ? `[--${option.name}]` : `[--${option.name} <value>]`));
  return ["mds", ...words, ...args, ...options].join(" ");
}
