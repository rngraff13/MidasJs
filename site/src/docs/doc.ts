/** The three parts of the documentation. */
export type DocSection = "tutorial" | "guide" | "reference";

/** A run of text inside a paragraph, list item, or table cell. */
export interface Inline {
  kind: "text" | "code" | "strong" | "link";
  text: string;
  /** For links: the target. Internal targets start with "/". */
  href?: string;
}

/** A line of a code block; `added` marks lines new since the previous step of the tutorial. */
export interface CodeLine {
  text: string;
  added: boolean;
}

export interface HeadingBlock {
  kind: "heading";
  level: 2 | 3;
  text: string;
  /** The heading's id, for links such as `/reference/error-codes#template-type`. */
  anchor: string;
}

export interface ParagraphBlock {
  kind: "paragraph";
  inlines: Inline[];
}

export interface ListBlock {
  kind: "list";
  items: Inline[][];
}

export interface TableBlock {
  kind: "table";
  header: Inline[][];
  rows: Inline[][][];
}

/**
 * A code block. Tutorial steps use special kinds: `mds` (commands to run),
 * `file` (the full new content of `path`), and `delete` (paths to remove).
 */
export interface CodeBlock {
  kind: "code";
  language: string;
  /** For `file` blocks: the path inside the project. */
  path: string | null;
  /** For `file` blocks: whether the path appears for the first time. */
  created: boolean;
  lines: CodeLine[];
}

/** A live example, mounted as an island on the static page. */
export interface DemoBlock {
  kind: "demo";
  name: string;
}

export type Block = HeadingBlock | ParagraphBlock | ListBlock | TableBlock | CodeBlock | DemoBlock;

/**
 * One page of documentation, parsed from `site/content/<section>/NN-<slug>.md`.
 * @model
 */
export interface Doc {
  section: DocSection;
  slug: string;
  /** Position within the section, from 1. */
  number: number;
  title: string;
  summary: string;
  blocks: Block[];
}
