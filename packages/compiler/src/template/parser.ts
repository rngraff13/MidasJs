import type { Position, TemplateAttribute, TemplateElement, TemplateNode, TextPart } from "./ast.js";

const VOID_ELEMENTS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr",
]);
const RAW_TEXT_ELEMENTS = new Set(["script", "style", "textarea", "title"]);
// Common named entities. Numeric references (&#8592; &#x2190;) cover everything else.
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", trade: "™",
  hellip: "…", mdash: "—", ndash: "–", laquo: "«", raquo: "»", lsquo: "‘", rsquo: "’",
  ldquo: "“", rdquo: "”", times: "×", divide: "÷", plusmn: "±", minus: "−", deg: "°",
  middot: "·", bull: "•", sect: "§", para: "¶", euro: "€", pound: "£", yen: "¥",
  cent: "¢", larr: "←", rarr: "→", uarr: "↑", darr: "↓", harr: "↔", check: "✓",
  hearts: "♥", star: "☆", ensp: " ", emsp: " ", thinsp: " ", zwj: "‍", zwnj: "‌",
};

export interface TemplateParseError {
  readonly message: string;
  readonly position: Position;
}

export interface ParsedTemplate {
  readonly nodes: readonly TemplateNode[];
  readonly errors: readonly TemplateParseError[];
}

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (match, body: string) => {
    if (body.startsWith("#x")) {
      return String.fromCodePoint(parseInt(body.slice(2), 16));
    }
    if (body.startsWith("#")) {
      return String.fromCodePoint(parseInt(body.slice(1), 10));
    }
    return NAMED_ENTITIES[body] ?? match;
  });
}

interface OpenElement {
  readonly name: string;
  readonly attributes: TemplateAttribute[];
  readonly children: TemplateNode[];
  readonly position: Position;
  readonly svg: boolean;
}

/**
 * A small, case-preserving HTML parser for Midas views.
 *
 * It preserves attribute case (so `(valueChange)` survives), tracks positions
 * for diagnostics, requires explicit closing tags for non-void elements, and
 * drops whitespace-only text and comments.
 */
export function parseTemplate(source: string): ParsedTemplate {
  return new Parser(source).parse();
}

class Parser {
  private index = 0;
  private line = 1;
  private column = 1;
  private readonly errors: TemplateParseError[] = [];
  private readonly root: TemplateNode[] = [];
  private readonly stack: OpenElement[] = [];

  constructor(private readonly source: string) {}

  parse(): ParsedTemplate {
    while (this.index < this.source.length) {
      if (this.startsWith("<!--")) {
        this.skipComment();
      } else if (this.startsWith("</")) {
        this.parseCloseTag();
      } else if (this.startsWith("<") && /[a-zA-Z]/.test(this.peek(1))) {
        this.parseOpenTag();
      } else {
        this.parseText();
      }
    }
    for (const open of this.stack.reverse()) {
      this.error(`Element <${open.name}> is not closed.`, open.position);
    }
    return { nodes: this.root, errors: this.errors };
  }

  private get children(): TemplateNode[] {
    return this.stack.at(-1)?.children ?? this.root;
  }

  private parseText(): void {
    const start = this.position();
    let text = "";
    while (this.index < this.source.length && !this.isTagStart()) {
      text += this.advance();
    }
    this.pushText(text, start);
  }

  private isTagStart(): boolean {
    return this.startsWith("<!--") || this.startsWith("</") || (this.startsWith("<") && /[a-zA-Z]/.test(this.peek(1)));
  }

  private pushText(text: string, start: Position): void {
    const inPre = this.stack.some((element) => element.name === "pre");
    if (!inPre && text.trim() === "") {
      return;
    }
    const parts = this.splitInterpolation(text, start);
    if (parts.length > 0) {
      this.children.push({ type: "text", parts, position: start });
    }
  }

  private splitInterpolation(text: string, start: Position): TextPart[] {
    const parts: TextPart[] = [];
    let cursor = 0;
    while (cursor < text.length) {
      const open = text.indexOf("{{", cursor);
      if (open === -1) {
        parts.push({ kind: "static", text: decodeEntities(text.slice(cursor)) });
        break;
      }
      if (open > cursor) {
        parts.push({ kind: "static", text: decodeEntities(text.slice(cursor, open)) });
      }
      const close = text.indexOf("}}", open + 2);
      const position = offsetPosition(start, text, open + 2);
      if (close === -1) {
        this.error("Unterminated interpolation: missing '}}'.", offsetPosition(start, text, open));
        break;
      }
      const expression = text.slice(open + 2, close);
      if (expression.trim() === "") {
        this.error("Empty interpolation.", position);
      } else {
        parts.push({ kind: "expression", source: expression, position });
      }
      cursor = close + 2;
    }
    return parts;
  }

  private parseOpenTag(): void {
    const position = this.position();
    this.advance(); // <
    const name = this.readWhile((char) => /[^\s/>]/.test(char));
    const attributes: TemplateAttribute[] = [];
    let selfClosing = false;

    for (;;) {
      this.skipWhitespace();
      if (this.index >= this.source.length) {
        this.error(`Unterminated start tag <${name}>.`, position);
        return;
      }
      if (this.startsWith("/>")) {
        this.advance(2);
        selfClosing = true;
        break;
      }
      if (this.startsWith(">")) {
        this.advance();
        break;
      }
      const attribute = this.parseAttribute();
      if (attribute) {
        if (attributes.some((existing) => existing.name === attribute.name)) {
          this.error(`Duplicate attribute '${attribute.name}' on <${name}>.`, attribute.position);
        }
        attributes.push(attribute);
      }
    }

    const parentSvg = this.stack.at(-1)?.svg ?? false;
    const svg = parentSvg || name === "svg";
    const lower = name.toLowerCase();

    if (VOID_ELEMENTS.has(lower) || selfClosing) {
      this.children.push({ type: "element", name, attributes, children: [], position, svg });
      return;
    }
    if (RAW_TEXT_ELEMENTS.has(lower)) {
      this.parseRawText(name, attributes, position, svg);
      return;
    }
    this.stack.push({ name, attributes, children: [], position, svg });
  }

  private parseRawText(name: string, attributes: TemplateAttribute[], position: Position, svg: boolean): void {
    const start = this.position();
    const closing = `</${name}`;
    const end = this.source.toLowerCase().indexOf(closing.toLowerCase(), this.index);
    const text = end === -1 ? this.source.slice(this.index) : this.source.slice(this.index, end);
    this.advance(text.length);
    const children: TemplateNode[] = [];
    if (text.length > 0) {
      const parts: TextPart[] = name.toLowerCase() === "textarea" || name.toLowerCase() === "title"
        ? this.splitInterpolation(text, start)
        : [{ kind: "static", text }];
      children.push({ type: "text", parts, position: start });
    }
    this.children.push({ type: "element", name, attributes, children, position, svg });
    if (end === -1) {
      this.error(`Element <${name}> is not closed.`, position);
      return;
    }
    this.advance(closing.length);
    this.readWhile((char) => char !== ">");
    this.advance();
  }

  private parseAttribute(): TemplateAttribute | null {
    const position = this.position();
    const name = this.readWhile((char) => /[^\s=/>"']/.test(char));
    if (name === "") {
      this.error(`Unexpected character '${this.peek()}' in tag.`, position);
      this.advance();
      return null;
    }
    this.skipWhitespace();
    if (!this.startsWith("=")) {
      return { name, value: null, position, valuePosition: null };
    }
    this.advance();
    this.skipWhitespace();
    const quote = this.peek();
    if (quote === '"' || quote === "'") {
      this.advance();
      const valuePosition = this.position();
      const value = this.readWhile((char) => char !== quote);
      if (this.index >= this.source.length) {
        this.error(`Unterminated value for attribute '${name}'.`, position);
      } else {
        this.advance();
      }
      return { name, value: decodeEntities(value), position, valuePosition };
    }
    const valuePosition = this.position();
    const value = this.readWhile((char) => /[^\s>]/.test(char) && !this.startsWith("/>"));
    return { name, value: decodeEntities(value), position, valuePosition };
  }

  private parseCloseTag(): void {
    const position = this.position();
    this.advance(2);
    const name = this.readWhile((char) => /[^\s>]/.test(char));
    this.readWhile((char) => char !== ">");
    this.advance();
    const open = this.stack.at(-1);
    if (!open) {
      this.error(`Unexpected closing tag </${name}>.`, position);
      return;
    }
    if (open.name !== name) {
      this.error(`Closing tag </${name}> does not match <${open.name}> opened at line ${open.position.line}.`, position);
      if (!this.stack.some((element) => element.name === name)) {
        return;
      }
      while (this.stack.at(-1)?.name !== name) {
        this.closeTop();
      }
    }
    this.closeTop();
  }

  private closeTop(): void {
    const open = this.stack.pop()!;
    const element: TemplateElement = {
      type: "element",
      name: open.name,
      attributes: open.attributes,
      children: open.children,
      position: open.position,
      svg: open.svg,
    };
    this.children.push(element);
  }

  private skipComment(): void {
    const start = this.position();
    const end = this.source.indexOf("-->", this.index + 4);
    if (end === -1) {
      this.error("Unterminated comment.", start);
      this.advance(this.source.length - this.index);
      return;
    }
    this.advance(end + 3 - this.index);
  }

  private skipWhitespace(): void {
    this.readWhile((char) => /\s/.test(char));
  }

  private readWhile(predicate: (char: string) => boolean): string {
    let text = "";
    while (this.index < this.source.length && predicate(this.peek())) {
      text += this.advance();
    }
    return text;
  }

  private startsWith(text: string): boolean {
    return this.source.startsWith(text, this.index);
  }

  private peek(offset = 0): string {
    return this.source[this.index + offset] ?? "";
  }

  private advance(count = 1): string {
    let consumed = "";
    for (let i = 0; i < count && this.index < this.source.length; i++) {
      const char = this.source[this.index++]!;
      consumed += char;
      if (char === "\n") {
        this.line++;
        this.column = 1;
      } else {
        this.column++;
      }
    }
    return consumed;
  }

  private position(): Position {
    return { line: this.line, column: this.column };
  }

  private error(message: string, position: Position): void {
    this.errors.push({ message, position });
  }
}

/** Position of `text[offset]`, given that `text` starts at `start`. */
export function offsetPosition(start: Position, text: string, offset: number): Position {
  let { line, column } = start;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text[i] === "\n") {
      line++;
      column = 1;
    } else {
      column++;
    }
  }
  return { line, column };
}
