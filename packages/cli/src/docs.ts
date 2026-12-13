import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CommandError, type CommandSpec, type OptionSpec } from "./command.js";

/**
 * The Midas documentation (the guide and reference pages of the documentation
 * site) served through `mds docs`. The published package bundles the pages in
 * `docs/` when it is packed; in the Midas repository they are read from
 * `site/content/`. Either way they match the installed version.
 */

export type DocKind = "guide" | "reference";

export interface DocSection {
  /** `null` for the text before the first `##` heading. */
  readonly heading: string | null;
  readonly anchor: string | null;
  /** The whole section, including its subsections. */
  readonly text: string;
  /** Its `###` subsections (for example one per error code), which `--section` and search can address directly. */
  readonly subsections: readonly DocSubsection[];
  /** The text before the first subsection. */
  readonly intro: string;
}

export interface DocSubsection {
  readonly heading: string;
  readonly anchor: string;
  readonly text: string;
}

export interface DocPage {
  readonly kind: DocKind;
  /** The topic name: the file name without its `NN-` prefix. */
  readonly topic: string;
  readonly title: string;
  readonly summary: string;
  readonly body: string;
  readonly sections: readonly DocSection[];
}

export interface DocSearchHit {
  readonly topic: string;
  readonly title: string;
  readonly heading: string | null;
  readonly snippet: string;
  readonly command: string;
}

/** The page agents and newcomers should read first. */
export const ESSENTIALS = "essentials";

const KINDS: readonly DocKind[] = ["guide", "reference"];

export function anchorOf(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/`/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Site links become commands: `[routing](/guide/routing)` -> `routing (mds docs show routing)`. */
export function rewriteLinks(markdown: string): string {
  let fenced = false;
  return markdown
    .split("\n")
    .map((line) => {
      if (line.trimStart().startsWith("```")) {
        fenced = !fenced;
        return line;
      }
      if (fenced) {
        return line;
      }
      return line.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, text: string, href: string) => {
        const internal = /^\/(guide|reference)\/([a-z0-9-]+)(?:#([a-z0-9-]+))?$/.exec(href);
        if (internal) {
          return `${text} (mds docs show ${internal[2]}${internal[3] ? ` --section ${internal[3]}` : ""})`;
        }
        if (href.startsWith("/tutorial")) {
          return `${text} (the tutorial on the documentation site)`;
        }
        return `${text} (${href})`;
      });
    })
    .join("\n");
}

function parsePage(kind: DocKind, file: string, source: string): DocPage {
  const normalized = source.replace(/\r\n/g, "\n");
  const front = /^---\n([\s\S]*?)\n---\n/.exec(normalized);
  const attributes: Record<string, string> = {};
  for (const line of (front?.[1] ?? "").split("\n")) {
    const separator = line.indexOf(":");
    if (separator > 0) {
      attributes[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
    }
  }
  const body = rewriteLinks(normalized.slice(front ? front[0].length : 0).trim());
  const sections = splitHeadings(body, "##").map(({ heading, text }): DocSection => {
    const [intro, ...subsections] = splitHeadings(text, "###");
    return {
      heading,
      anchor: heading ? anchorOf(heading) : null,
      text,
      intro: intro?.heading === null ? intro.text : "",
      subsections: [intro, ...subsections]
        .filter((part): part is { heading: string; text: string } => !!part && part.heading !== null)
        .map((part) => ({ heading: part.heading, anchor: anchorOf(part.heading), text: part.text })),
    };
  });
  const topic = path.basename(file, ".md").replace(/^\d+-/, "");
  return {
    kind,
    topic,
    title: attributes["title"] ?? topic,
    summary: attributes["summary"] ?? "",
    body,
    sections: sections.filter((section) => section.heading !== null || section.text !== ""),
  };
}

/** Where the pages are: bundled in the package, or the repository's site content. */
export function docsRoot(): string | null {
  const candidates = [new URL("../docs/", import.meta.url), new URL("../../../site/content/", import.meta.url)].map((url) => fileURLToPath(url));
  return candidates.find((candidate) => existsSync(path.join(candidate, "reference"))) ?? null;
}

export class DocsLibrary {
  private static cached: DocsLibrary | null = null;

  constructor(readonly pages: readonly DocPage[]) {}

  static fromDirectory(root: string): DocsLibrary {
    const pages: DocPage[] = [];
    for (const kind of KINDS) {
      const directory = path.join(root, kind);
      if (!existsSync(directory)) {
        continue;
      }
      for (const file of readdirSync(directory).filter((name) => /^\d+-[a-z0-9-]+\.md$/.test(name)).sort()) {
        pages.push(parsePage(kind, file, readFileSync(path.join(directory, file), "utf8")));
      }
    }
    return new DocsLibrary(pages);
  }

  static installed(): DocsLibrary {
    if (!DocsLibrary.cached) {
      const root = docsRoot();
      if (!root) {
        throw new CommandError("DOCS_UNAVAILABLE", "The documentation is not available in this installation of @midasjs/cli.", {});
      }
      DocsLibrary.cached = DocsLibrary.fromDirectory(root);
    }
    return DocsLibrary.cached;
  }

  /** Finds a page by topic (`routing`), `kind/topic` (`guide/routing`), or title. */
  find(name: string): DocPage | null {
    const wanted = name.trim().toLowerCase().replace(/^\/+/, "");
    return (
      this.pages.find((page) => page.topic === wanted || `${page.kind}/${page.topic}` === wanted || page.title.toLowerCase() === wanted) ?? null
    );
  }

  /** Topics whose name or title shares a word with `name`, for "did you mean" hints. */
  suggest(name: string): DocPage[] {
    const words = name.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2);
    const stem = (word: string) => word.replace(/s$/, "");
    return this.pages.filter((page) => {
      const own = `${page.topic} ${page.title.toLowerCase()}`.split(/[^a-z0-9]+/).map(stem);
      return words.some((word) => own.some((candidate) => candidate.startsWith(stem(word)) || (candidate.length > 3 && stem(word).startsWith(candidate))));
    });
  }

  /** Sections containing every word of the query, best first. */
  search(query: string, limit = 10): DocSearchHit[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) {
      return [];
    }
    const hits: Array<DocSearchHit & { score: number }> = [];
    for (const page of this.pages) {
      // Sections with subsections are searched part by part, so a hit points at the subsection.
      const units = page.sections.flatMap((section) =>
        section.subsections.length === 0
          ? [{ heading: section.heading, anchor: section.anchor, text: section.text }]
          : [
              ...(section.intro ? [{ heading: section.heading, anchor: section.anchor, text: section.intro }] : []),
              ...section.subsections.map((part) => ({ heading: `${section.heading} > ${part.heading}`, anchor: part.anchor, text: part.text, own: part.heading })),
            ],
      );
      for (const section of units) {
        const heading = (("own" in section ? section.own : section.heading) ?? page.title).toLowerCase();
        const haystack = `${heading}\n${section.text.toLowerCase()}`;
        if (!words.every((word) => haystack.includes(word))) {
          continue;
        }
        // Headings matter most; repeated mentions count a little, so long generated
        // reference sections do not outrank the section that is about the words.
        const occurrences = words.reduce((total, word) => total + Math.min(haystack.split(word).length - 1, 3), 0);
        const score = words.filter((word) => heading.includes(word)).length * 10 + occurrences + (page.topic === ESSENTIALS ? 2 : 0);
        hits.push({
          topic: page.topic,
          title: page.title,
          heading: section.heading,
          snippet: snippet(section.text, words),
          command: `mds docs show ${page.topic}${section.anchor ? ` --section ${section.anchor}` : ""}`,
          score,
        });
      }
    }
    return hits
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ score: _score, ...hit }) => hit);
  }
}

/** Splits Markdown at headings of exactly `marker` (`##` or `###`), outside code fences. */
function splitHeadings(markdown: string, marker: "##" | "###"): Array<{ heading: string | null; text: string }> {
  const parts: Array<{ heading: string | null; text: string }> = [];
  const pattern = marker === "##" ? /^##\s+(.+)$/ : /^###\s+(.+)$/;
  let current: { heading: string | null; lines: string[] } = { heading: null, lines: [] };
  let fenced = false;
  for (const line of markdown.split("\n")) {
    if (line.trimStart().startsWith("```")) {
      fenced = !fenced;
    }
    const heading = !fenced && pattern.exec(line);
    if (heading) {
      parts.push({ heading: current.heading, text: current.lines.join("\n").trim() });
      current = { heading: heading[1]!.trim(), lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  parts.push({ heading: current.heading, text: current.lines.join("\n").trim() });
  return parts;
}

function snippet(text: string, words: readonly string[]): string {
  const lines = text.split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("```") && !/^\|[-| ]+\|$/.test(line));
  const line = lines.find((candidate) => words.some((word) => candidate.toLowerCase().includes(word))) ?? lines[0] ?? "";
  return line.length > 160 ? `${line.slice(0, 157)}...` : line;
}

// ---- commands -------------------------------------------------------------------

const SECTION: OptionSpec = { name: "section", type: "string", description: "Show only this section: its anchor (route-parameters) or words from its heading." };

function pageNotFound(library: DocsLibrary, name: string): CommandError {
  const suggestions = library.suggest(name).slice(0, 5);
  return new CommandError(
    "DOC_NOT_FOUND",
    `No documentation page '${name}'.${suggestions.length ? ` Similar: ${suggestions.map((page) => page.topic).join(", ")}.` : ""}`,
    { topic: name, suggestions: suggestions.map((page) => page.topic) },
    [...suggestions.map((page) => `mds docs show ${page.topic}`), "mds docs list"],
  );
}

export const docsList: CommandSpec = {
  id: "docs.list",
  summary: "List the documentation pages (guide and reference) for this version of Midas. Start with 'mds docs show essentials'.",
  arguments: [],
  options: [],
  output: "{ start: string, pages: Array<{ kind: 'guide' | 'reference', topic, title, summary, command }> }",
  sideEffects: "none",
  related: ["docs.show", "docs.search", "guide"],
  run() {
    const library = DocsLibrary.installed();
    const pages = library.pages.map((page) => ({ kind: page.kind, topic: page.topic, title: page.title, summary: page.summary, command: `mds docs show ${page.topic}` }));
    const width = Math.max(...pages.map((page) => page.topic.length));
    const group = (kind: DocKind) => pages.filter((page) => page.kind === kind).map((page) => `  ${page.topic.padEnd(width)}  ${page.summary}`);
    const text = [
      `Start here: mds docs show ${ESSENTIALS}`,
      "",
      "Guide",
      ...group("guide"),
      "",
      "Reference",
      ...group("reference"),
      "",
      "Show a page: mds docs show <topic> [--section <heading>]. Search: mds docs search \"<words>\".",
    ].join("\n");
    return { result: { start: `mds docs show ${ESSENTIALS}`, pages }, text };
  },
};

export const docsShow: CommandSpec = {
  id: "docs.show",
  summary: "Print a documentation page as Markdown, or one of its sections. 'essentials' covers the syntax and APIs needed to start.",
  arguments: [{ name: "topic", description: "Page topic from 'mds docs list', e.g. essentials, routing, template-syntax." }],
  options: [SECTION],
  output: "{ kind, topic, title, summary, section: string | null, sections: Array<{ heading, anchor }>, markdown }",
  sideEffects: "none",
  related: ["docs.list", "docs.search"],
  run(_context, args, options) {
    const library = DocsLibrary.installed();
    const page = library.find(args[0]!);
    if (!page) {
      throw pageNotFound(library, args[0]!);
    }
    const sections = page.sections.filter((section) => section.heading).map((section) => ({ heading: section.heading!, anchor: section.anchor! }));
    const wanted = typeof options["section"] === "string" ? options["section"] : null;
    let markdown = `# ${page.title}\n\n${page.body}`;
    let shown: string | null = null;
    if (wanted !== null) {
      const needle = wanted.toLowerCase();
      const parts = page.sections.flatMap((section) => section.subsections);
      // An exact anchor wins (a section first, then a subsection such as an error code); then headings containing the words.
      const exact = page.sections.filter((section) => section.anchor === anchorOf(wanted));
      const exactPart = parts.filter((part) => part.anchor === anchorOf(wanted));
      const loose = page.sections.filter((section) => section.heading?.toLowerCase().includes(needle));
      const loosePart = parts.filter((part) => part.heading.toLowerCase().includes(needle));
      const matches: Array<{ heading: string | null; text: string }> = exact.length ? exact : exactPart.length ? exactPart : loose.length ? loose : loosePart;
      if (!matches.length) {
        throw new CommandError(
          "DOC_SECTION_NOT_FOUND",
          `'${page.topic}' has no section '${wanted}'. Sections: ${sections.map((section) => section.anchor).join(", ")}.`,
          { topic: page.topic, section: wanted, sections },
          [`mds docs show ${page.topic}`],
        );
      }
      shown = matches[0]!.heading;
      markdown = matches.map((section) => `# ${page.title}: ${section.heading}\n\n${section.text}`).join("\n\n");
    }
    const next = page.topic === ESSENTIALS ? ["mds docs list"] : wanted ? [`mds docs show ${page.topic}`] : ["mds docs list"];
    return {
      result: { kind: page.kind, topic: page.topic, title: page.title, summary: page.summary, section: shown, sections, markdown },
      text: markdown,
      next,
    };
  },
};

export const docsSearch: CommandSpec = {
  id: "docs.search",
  summary: "Find documentation sections that contain every word of a query, e.g. mds docs search \"route parameter\".",
  arguments: [{ name: "query", description: "Words to look for; quote several words." }],
  options: [],
  output: "{ query, hits: Array<{ topic, title, heading, snippet, command }> }",
  sideEffects: "none",
  related: ["docs.show", "docs.list"],
  run(_context, args) {
    const library = DocsLibrary.installed();
    const hits = library.search(args[0]!);
    const text = hits.length
      ? hits.map((hit) => `${hit.title}${hit.heading ? ` > ${hit.heading}` : ""}\n  ${hit.snippet}\n  ${hit.command}`).join("\n\n")
      : `No section mentions all of: ${args[0]}. Try fewer words, or mds docs list.`;
    return { result: { query: args[0], hits }, text, next: hits.length ? [hits[0]!.command] : ["mds docs list"] };
  },
};

export const DOCS_COMMANDS: readonly CommandSpec[] = [docsList, docsShow, docsSearch];
