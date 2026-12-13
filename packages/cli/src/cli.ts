import type { CommandErrorCode } from "@midasjs/core/internal";
import path from "node:path";
import { ProjectConfigError, type Diagnostic } from "@midasjs/compiler";
import { CommandError, usage, type CommandResult, type CommandSpec, type ParsedOptions } from "./command.js";
import { COMMANDS, GLOBAL_OPTIONS } from "./commands.js";
import { cliVersion } from "./version.js";

export interface CliIO {
  readonly cwd: string;
  write(text: string): void;
}

/**
 * Version of the `--json` envelope and result formats. Within a major version of
 * Midas, fields are only added, never renamed or removed; a breaking change to
 * the output increments this number.
 */
export const SCHEMA_VERSION = 1;

/** The `--json` envelope. Field names are stable; see `schema/envelope.schema.json`. */
export interface Envelope {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly ok: boolean;
  readonly command: string | null;
  readonly result?: unknown;
  readonly error?: { readonly code: CommandErrorCode; readonly message: string; readonly details: Readonly<Record<string, unknown>> };
  readonly diagnostics: readonly Diagnostic[];
  readonly next: readonly string[];
}

interface Parsed {
  readonly spec: CommandSpec | null;
  readonly positional: string[];
  readonly options: Record<string, string | boolean>;
}

function findSpec(words: readonly string[]): { spec: CommandSpec | null; consumed: number } {
  const two = COMMANDS.find((spec) => spec.id === `${words[0]}.${words[1]}`);
  if (two) {
    return { spec: two, consumed: 2 };
  }
  const one = COMMANDS.find((spec) => spec.id === words[0]);
  return { spec: one ?? null, consumed: one ? 1 : 0 };
}

function parse(argv: readonly string[]): Parsed {
  const words: string[] = [];
  const options: Record<string, string | boolean> = {};
  const known = new Map<string, "boolean" | "string">(GLOBAL_OPTIONS.map((option) => [option.name, option.type]));
  const pending = [...argv];
  // Command-specific option types are not known until the command is found; look ahead,
  // skipping the values of global options that take one (`--root <dir>`).
  const commandWords: string[] = [];
  for (let index = 0; index < argv.length; index++) {
    const word = argv[index]!;
    if (word.startsWith("--")) {
      if (!word.includes("=") && known.get(word.slice(2)) === "string") {
        index++;
      }
    } else {
      commandWords.push(word);
    }
  }
  const { spec } = findSpec(commandWords);
  spec?.options.forEach((option) => known.set(option.name, option.type));

  while (pending.length) {
    const word = pending.shift()!;
    if (!word.startsWith("--")) {
      words.push(word);
      continue;
    }
    const [name, inline] = word.slice(2).split("=", 2) as [string, string | undefined];
    const type = known.get(name);
    if (!type) {
      throw new CommandError("UNKNOWN_OPTION", `Unknown option '--${name}'.`, { option: name }, spec ? [`mds describe ${spec.id}`] : ["mds capabilities"]);
    }
    if (type === "boolean") {
      options[name] = inline === undefined ? true : inline !== "false";
    } else {
      const value = inline ?? pending.shift();
      if (value === undefined) {
        throw new CommandError("MISSING_OPTION_VALUE", `Option '--${name}' requires a value.`, { option: name });
      }
      options[name] = value;
    }
  }
  const found = findSpec(words);
  return { spec: found.spec, positional: words.slice(found.consumed), options };
}

function render(envelope: Envelope, text: string | null, json: boolean): string {
  if (json) {
    return `${JSON.stringify(envelope, null, 2)}\n`;
  }
  if (!envelope.ok && envelope.error) {
    const next = envelope.next.length ? `\nTry:\n${envelope.next.map((command) => `  ${command}`).join("\n")}` : "";
    return `error ${envelope.error.code}: ${envelope.error.message}${next}\n`;
  }
  const next = envelope.next.length ? `\n\nNext:\n${envelope.next.map((command) => `  ${command}`).join("\n")}` : "";
  return `${text ?? ""}${next}\n`;
}

/** Runs `mds` with the given arguments. Returns the process exit code. */
export function runCli(argv: readonly string[], io: CliIO): number {
  const json = argv.includes("--json");
  if (argv.length > 0 && argv.every((word) => word === "--version" || word === "-v" || word === "--json")) {
    const version = cliVersion();
    io.write(json ? `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, ok: true, command: "version", result: { version }, diagnostics: [], next: [] }, null, 2)}\n` : `mds ${version}\n`);
    return 0;
  }
  let command: string | null = null;
  try {
    const parsed = parse(argv);
    if (!parsed.spec) {
      const attempted = argv.filter((word) => !word.startsWith("--")).slice(0, 2).join(" ");
      throw new CommandError(
        attempted ? "UNKNOWN_COMMAND" : "NO_COMMAND",
        attempted ? `Unknown command '${attempted}'.` : "No command given.",
        { argv },
        ["mds capabilities"],
      );
    }
    command = parsed.spec.id;
    if (parsed.positional.length !== parsed.spec.arguments.length) {
      throw new CommandError(
        "INVALID_ARGUMENTS",
        `Expected ${parsed.spec.arguments.length} argument(s): ${usage(parsed.spec)}`,
        { expected: parsed.spec.arguments.map((argument) => argument.name), received: parsed.positional },
        [`mds describe ${parsed.spec.id}`],
      );
    }
    const root = path.resolve(io.cwd, typeof parsed.options["root"] === "string" ? parsed.options["root"] : ".");
    const options: ParsedOptions = parsed.options;
    const result: CommandResult = parsed.spec.run({ root }, parsed.positional, options);
    const envelope: Envelope = {
      schemaVersion: SCHEMA_VERSION,
      ok: true,
      command,
      result: result.result,
      diagnostics: result.diagnostics ?? [],
      next: result.next ?? [],
    };
    io.write(render(envelope, result.text, json));
    return result.exitCode ?? 0;
  } catch (error) {
    const failure =
      error instanceof CommandError
        ? error
        : error instanceof ProjectConfigError
          ? new CommandError(error.code, error.message, {}, ["mds --root <project-dir> ..."])
          : new CommandError("INTERNAL_ERROR", error instanceof Error ? error.message : String(error));
    const envelope: Envelope = {
      schemaVersion: SCHEMA_VERSION,
      ok: false,
      command,
      error: { code: failure.code, message: failure.message, details: failure.details },
      diagnostics: [],
      // Every code is explained in the error code reference; point there when there is nothing more specific to try.
      next: failure.next.length ? failure.next : [`mds docs show error-codes --section ${failure.code}`],
    };
    io.write(render(envelope, null, json));
    return failure.code === "INTERNAL_ERROR" ? 70 : 2;
  }
}
