import { Service } from "@midasjs/core";
import type { Block, Doc, DocSection } from "./doc.js";
import { markAdded, parseMarkdown } from "./markdown.js";
import previousFiles from "../../content/tutorial/previous.json";

/** Every Markdown file under site/content, bundled as text at build time. */
const SOURCES = import.meta.glob<string>("../../content/*/*.md", { query: "?raw", import: "default", eager: true });

/**
 * For each tutorial step that writes a file: the file as it was before the step,
 * or null when the step creates it. Recorded by `npm run tutorial:check -- --update`.
 */
const PREVIOUS = previousFiles as Record<string, string | null>;

const SECTIONS: readonly DocSection[] = ["tutorial", "guide", "reference"];

export const SECTION_TITLES: Readonly<Record<DocSection, string>> = {
  tutorial: "Tutorial",
  guide: "Guide",
  reference: "Reference",
};

function load(): Doc[] {
  const docs: Doc[] = [];
  for (const [file, source] of Object.entries(SOURCES).sort(([a], [b]) => a.localeCompare(b))) {
    const match = /\/content\/(\w+)\/(\d+)-([\w-]+)\.md$/.exec(file);
    if (!match || !SECTIONS.includes(match[1] as DocSection)) {
      continue;
    }
    const section = match[1] as DocSection;
    const slug = match[3]!;
    const { attributes, blocks } = parseMarkdown(source);
    if (section === "tutorial") {
      highlightChanges(slug, blocks);
    }
    docs.push({ section, slug, number: Number(match[2]), title: attributes["title"] ?? slug, summary: attributes["summary"] ?? "", blocks });
  }
  return docs;
}

/** Marks the lines each `file` step adds to the file it changes. */
function highlightChanges(slug: string, blocks: Block[]): void {
  for (const block of blocks) {
    if (block.kind !== "code" || block.language !== "file" || !block.path) {
      continue;
    }
    const previous = PREVIOUS[`${slug}/${block.path}`];
    if (previous === undefined || previous === null) {
      block.created = previous === null;
      continue;
    }
    block.lines = markAdded(previous.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n"), block.lines.map((line) => line.text));
  }
}

const DOCS = load();

/** The documentation: tutorial chapters, guides, and reference pages, in reading order. */
@Service()
export class DocsService {
  readonly sections = SECTIONS;

  inSection(section: DocSection): readonly Doc[] {
    return DOCS.filter((doc) => doc.section === section);
  }

  find(section: DocSection, slug: string): Doc | undefined {
    return DOCS.find((doc) => doc.section === section && doc.slug === slug);
  }

  previous(doc: Doc): Doc | undefined {
    const docs = this.inSection(doc.section);
    return docs[docs.indexOf(doc) - 1];
  }

  next(doc: Doc): Doc | undefined {
    const docs = this.inSection(doc.section);
    const index = docs.indexOf(doc);
    return index === -1 ? undefined : docs[index + 1];
  }

  title(section: DocSection): string {
    return SECTION_TITLES[section];
  }

  /** The route parameters of a section's pages, for `static paths()`. */
  static paths(section: DocSection): { slug: string }[] {
    return DOCS.filter((doc) => doc.section === section).map((doc) => ({ slug: doc.slug }));
  }
}
