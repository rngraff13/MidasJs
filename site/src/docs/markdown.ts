import type { Block, CodeLine, Inline } from "./doc.js";

/**
 * A small Markdown reader for the documentation's own files. It supports what
 * the docs use, and nothing else: front matter, `##`/`###` headings, paragraphs,
 * `-` lists, tables (with `\|` for a literal bar), fenced code, and inline code,
 * `**strong**`, and `[links](/path)`. The result is structured blocks that the
 * page templates render; no HTML strings are produced.
 */
export interface ParsedMarkdown {
  attributes: Record<string, string>;
  blocks: Block[];
}

export function parseMarkdown(source: string): ParsedMarkdown {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const attributes: Record<string, string> = {};
  let index = 0;
  if (lines[0] === "---") {
    index = 1;
    while (index < lines.length && lines[index] !== "---") {
      const match = /^(\w+):\s*(.*)$/.exec(lines[index]!);
      if (match) {
        attributes[match[1]!] = match[2]!.trim();
      }
      index++;
    }
    index++;
  }

  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) {
      blocks.push({ kind: "paragraph", inlines: parseInline(paragraph.join(" ")) });
      paragraph = [];
    }
  };

  while (index < lines.length) {
    const line = lines[index]!;
    const fence = /^```(\S*)\s*(.*)$/.exec(line);
    if (fence) {
      flush();
      const body: string[] = [];
      index++;
      while (index < lines.length && lines[index] !== "```") {
        body.push(lines[index]!);
        index++;
      }
      index++;
      const language = fence[1] || "text";
      if (language === "demo") {
        blocks.push({ kind: "demo", name: body.join("").trim() });
      } else {
        blocks.push({ kind: "code", language, path: language === "file" ? fence[2]!.trim() : null, created: false, lines: body.map((text) => ({ text, added: false })) });
      }
      continue;
    }
    const heading = /^(#{2,3})\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      const text = heading[2]!.trim();
      blocks.push({ kind: "heading", level: heading[1]!.length as 2 | 3, text, anchor: anchorOf(text) });
      index++;
      continue;
    }
    if (/^- /.test(line)) {
      flush();
      const items: Inline[][] = [];
      while (index < lines.length && /^(- |  \S)/.test(lines[index]!)) {
        const text = lines[index]!.replace(/^- |^  /, "");
        if (lines[index]!.startsWith("- ")) {
          items.push(parseInline(text));
        } else {
          items[items.length - 1]!.push({ kind: "text", text: " " }, ...parseInline(text));
        }
        index++;
      }
      blocks.push({ kind: "list", items });
      continue;
    }
    if (line.startsWith("|")) {
      flush();
      const rows: Inline[][][] = [];
      while (index < lines.length && lines[index]!.startsWith("|")) {
        const row = lines[index]!;
        if (!/^\|[\s|:-]+\|$/.test(row)) {
          rows.push(splitCells(row).map(parseInline));
        }
        index++;
      }
      blocks.push({ kind: "table", header: rows[0] ?? [], rows: rows.slice(1) });
      continue;
    }
    if (!line.trim()) {
      flush();
    } else {
      paragraph.push(line.trim());
    }
    index++;
  }
  flush();
  return { attributes, blocks };
}

/** Splits a table row on unescaped bars; `\|` becomes a literal bar. */
function splitCells(row: string): string[] {
  const cells: string[] = [];
  let current = "";
  for (let i = 1; i < row.length; i++) {
    const char = row[i]!;
    if (char === "\\" && row[i + 1] === "|") {
      current += "|";
      i++;
    } else if (char === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  return cells;
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&middot;": "·", "&larr;": "←", "&rarr;": "→", "&nbsp;": " " };

export function parseInline(text: string): Inline[] {
  const result: Inline[] = [];
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match.index > last) {
      result.push({ kind: "text", text: decode(text.slice(last, match.index)) });
    }
    if (match[1] !== undefined) {
      result.push({ kind: "code", text: match[1] });
    } else if (match[2] !== undefined) {
      result.push({ kind: "strong", text: decode(match[2]) });
    } else {
      result.push({ kind: "link", text: decode(match[3]!), href: match[4]! });
    }
    last = pattern.lastIndex;
  }
  if (last < text.length) {
    result.push({ kind: "text", text: decode(text.slice(last)) });
  }
  return result;
}

function decode(text: string): string {
  return text.replace(/&[a-z]+;/g, (entity) => ENTITIES[entity] ?? entity);
}

/**
 * Marks the lines of `next` that are not in `previous` (a longest-common-
 * subsequence diff), so a tutorial step highlights what it changes in a file.
 */
export function markAdded(previous: readonly string[], next: readonly string[]): CodeLine[] {
  const rows = previous.length;
  const columns = next.length;
  const table: number[][] = Array.from({ length: rows + 1 }, () => new Array<number>(columns + 1).fill(0));
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = columns - 1; j >= 0; j--) {
      table[i]![j] = previous[i] === next[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }
  const added = new Array<boolean>(columns).fill(true);
  let i = 0;
  let j = 0;
  while (i < rows && j < columns) {
    if (previous[i] === next[j]) {
      added[j] = false;
      i++;
      j++;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
      i++;
    } else {
      j++;
    }
  }
  return next.map((text, index) => ({ text, added: added[index]! && text.trim() !== "" }));
}

/** A heading's id: lower case, with runs of other characters as `-` (the same anchors `mds docs show --section` uses). */
export function anchorOf(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/`/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
