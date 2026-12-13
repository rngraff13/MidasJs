// Reads an agent's transcript and measures how the agent worked.
//
// Each parser takes the transcript's text and returns the metrics below. Only
// Claude Code's format (`claude -p --output-format stream-json --verbose`) has a
// parser so far; to add another agent, add a parser to PARSERS and name it in
// bench.config.json under agent.transcript.
import { readText } from "./lib.mjs";

const EDITS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const LOOKS = new Set(["Read", "Glob", "Grep", "LS"]);

/** The category of a shell command, for counting what the agent ran. */
function bashKind(command) {
  const first = command.trim().replace(/^cd\s+\S+\s*&&\s*/, "");
  if (/^(npx\s+)?mds\b|npm run mds\b/.test(first)) {
    // Read-only AUI commands are orientation, like reading files.
    return /\bmds\s+(guide|capabilities|describe|\S+\s+(inspect|list|status))\b/.test(first) ? "mds-look" : "mds";
  }
  if (/^(npx\s+)?(ng|@angular\/cli)\b/.test(first)) return "ng";
  if (/^npm\s+(i|install|add)\b/.test(first)) return "install";
  if (/^npm\s+(run\s+)?(test|build)\b|^npx\s+(vitest|tsc|vite)\b/.test(first)) return "build-test";
  if (/^(ls|cat|head|tail|find|grep|rg|tree|dir|type)\b/.test(first)) return "look";
  return "other";
}

function claudeCode(text) {
  const metrics = {
    toolCalls: 0,
    byTool: {},
    bash: {},
    toolErrors: 0,
    /** Read/Glob/Grep/look commands before the first edit: orientation cost. */
    looksBeforeFirstEdit: 0,
    distinctFilesRead: 0,
    edits: 0,
    turns: null,
    durationMs: null,
    costUsd: null,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    finished: false,
    resultSubtype: null,
  };
  const filesRead = new Set();
  let edited = false;
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("{")) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event.type === "assistant") {
      for (const block of event.message?.content ?? []) {
        if (block.type !== "tool_use") continue;
        metrics.toolCalls++;
        metrics.byTool[block.name] = (metrics.byTool[block.name] ?? 0) + 1;
        let look = LOOKS.has(block.name);
        if (block.name === "Bash") {
          const kind = bashKind(String(block.input?.command ?? ""));
          metrics.bash[kind] = (metrics.bash[kind] ?? 0) + 1;
          look = kind === "look" || kind === "mds-look";
        }
        if (block.name === "Read" && block.input?.file_path) filesRead.add(block.input.file_path);
        if (EDITS.has(block.name)) {
          metrics.edits++;
          edited = true;
        } else if (look && !edited) {
          metrics.looksBeforeFirstEdit++;
        }
      }
    } else if (event.type === "user") {
      for (const block of Array.isArray(event.message?.content) ? event.message.content : []) {
        if (block.type === "tool_result" && block.is_error) metrics.toolErrors++;
      }
    } else if (event.type === "result") {
      metrics.finished = true;
      metrics.resultSubtype = event.subtype ?? null;
      metrics.turns = event.num_turns ?? null;
      metrics.durationMs = event.duration_ms ?? null;
      metrics.costUsd = event.total_cost_usd ?? null;
      const usage = event.usage ?? {};
      metrics.tokens = {
        input: usage.input_tokens ?? 0,
        output: usage.output_tokens ?? 0,
        cacheRead: usage.cache_read_input_tokens ?? 0,
        cacheWrite: usage.cache_creation_input_tokens ?? 0,
      };
    }
  }
  metrics.distinctFilesRead = filesRead.size;
  return metrics;
}

export const PARSERS = { "claude-code": claudeCode };

/** Metrics from a transcript file (plain or .gz), or null if there is no parser for the agent. */
export function transcriptMetrics(file, parser = "claude-code") {
  const parse = PARSERS[parser];
  return parse ? parse(readText(file)) : null;
}
