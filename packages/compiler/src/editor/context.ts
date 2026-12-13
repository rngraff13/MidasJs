import type { ExpressionMode } from "../template/expression.js";

// Where the cursor is in a template, from the raw text. Editors ask while the
// user types, so the text is often incomplete: this scanner never fails, and
// works on the text before the cursor plus a look ahead for the end of the
// current name or expression.

export type CursorContext =
  /** Typing an element name after `<`. */
  | { readonly kind: "tag-name"; readonly start: number; readonly end: number }
  /** Typing an attribute name inside a start tag. */
  | { readonly kind: "attribute-name"; readonly tag: string; readonly start: number; readonly end: number; readonly attributes: readonly string[] }
  /**
   * Inside a template expression: `{{ }}`, a binding's value, or the items of
   * `*for`. `start`/`end` bound the expression; `closed` is false when its
   * closing quote or `}}` has not been typed yet.
   */
  | {
      readonly kind: "expression";
      readonly tag: string | null;
      readonly attribute: string | null;
      readonly mode: ExpressionMode;
      readonly start: number;
      readonly end: number;
      readonly closed: boolean;
      /** What closes it: `"`, `'`, or `}}`. */
      readonly delimiter: string;
    }
  | { readonly kind: "none" };

const NAME = /[^\s=/>"'<]/;

/** The cursor context at `offset` in `text`. */
export function cursorContext(text: string, offset: number): CursorContext {
  let index = 0;
  while (index < offset) {
    if (text.startsWith("<!--", index)) {
      const close = text.indexOf("-->", index + 4);
      if (close === -1 || close + 3 > offset) {
        return { kind: "none" };
      }
      index = close + 3;
    } else if (text.startsWith("{{", index)) {
      const start = index + 2;
      // Text ends at the next tag, so an interpolation cannot contain `<`: a `}}` after one closes something else.
      const found = text.indexOf("}}", start);
      const tag = text.indexOf("<", start);
      const close = found !== -1 && (tag === -1 || found < tag) ? found : -1;
      if (close === -1 || close >= offset) {
        const end = close === -1 ? endOfUnclosed(text, start) : close;
        return { kind: "expression", tag: null, attribute: null, mode: "binding", start, end, closed: close !== -1, delimiter: "}}" };
      }
      index = close + 2;
    } else if (text[index] === "<" && /[A-Za-z]/.test(text[index + 1] ?? "")) {
      const result = scanTag(text, index, offset);
      if (result.context) {
        return result.context;
      }
      index = result.next;
    } else if (text[index] === "<" && index + 1 === offset) {
      return { kind: "tag-name", start: offset, end: offset };
    } else {
      index++;
    }
  }
  return { kind: "none" };
}

/** Scans a start tag beginning at `<`; returns a context if the cursor is inside it. */
function scanTag(text: string, open: number, offset: number): { readonly context: CursorContext } | { readonly context?: undefined; readonly next: number } {
  let index = open + 1;
  const nameStart = index;
  while (index < text.length && NAME.test(text[index]!)) {
    index++;
  }
  const tag = text.slice(nameStart, index);
  if (offset <= index) {
    return { context: { kind: "tag-name", start: nameStart, end: index } };
  }
  const attributes: string[] = [];
  for (;;) {
    while (index < text.length && /\s/.test(text[index]!) && index < offset) {
      index++;
    }
    if (index >= offset) {
      // Cursor after whitespace in the tag: a new attribute name.
      return { context: { kind: "attribute-name", tag, start: offset, end: nameEnd(text, offset), attributes: [...attributes, ...attributesFrom(text, nameEnd(text, offset))] } };
    }
    if (text[index] === ">" || text.startsWith("/>", index)) {
      return { next: index + 1 };
    }
    if (text[index] === "<") {
      // An unclosed tag followed by another tag.
      return { next: index };
    }
    const attributeStart = index;
    while (index < text.length && NAME.test(text[index]!)) {
      index++;
    }
    if (index === attributeStart) {
      index++;
      continue;
    }
    const name = text.slice(attributeStart, index);
    if (offset <= index) {
      return { context: { kind: "attribute-name", tag, start: attributeStart, end: index, attributes: [...attributes, ...attributesFrom(text, index)] } };
    }
    attributes.push(name);
    let cursor = index;
    while (cursor < text.length && /\s/.test(text[cursor]!)) {
      cursor++;
    }
    if (text[cursor] !== "=") {
      continue;
    }
    cursor++;
    while (cursor < text.length && /\s/.test(text[cursor]!)) {
      cursor++;
    }
    const quote = text[cursor];
    if (quote !== '"' && quote !== "'") {
      // Unquoted value.
      while (cursor < text.length && /[^\s>]/.test(text[cursor]!)) {
        cursor++;
      }
      index = cursor;
      if (offset <= index) {
        return { context: { kind: "none" } };
      }
      continue;
    }
    const valueStart = cursor + 1;
    const close = text.indexOf(quote, valueStart);
    if (close !== -1 && close < offset) {
      index = close + 1;
      continue;
    }
    if (offset < valueStart) {
      return { context: { kind: "none" } };
    }
    const end = close === -1 ? endOfUnclosed(text, valueStart) : close;
    return { context: expressionInValue(text, tag, name, valueStart, end, close !== -1, quote, offset) };
  }
}

/** The expression context for a cursor inside an attribute value, or `none` for static values. */
function expressionInValue(text: string, tag: string, attribute: string, start: number, end: number, closed: boolean, delimiter: string, offset: number): CursorContext {
  const mode: ExpressionMode | null =
    attribute.startsWith("[(") && attribute.endsWith(")]")
      ? "target"
      : attribute.startsWith("(")
        ? "event"
        : attribute.startsWith("[") || attribute === "*if" || attribute === "*for"
          ? "binding"
          : null;
  if (!mode) {
    return { kind: "none" };
  }
  if (attribute === "*for") {
    const value = text.slice(start, end);
    const match = /^\s*let\s+[A-Za-z_$][\w$]*\s+of\s+/.exec(value);
    if (!match || start + match[0].length > offset) {
      return { kind: "none" };
    }
    return { kind: "expression", tag, attribute, mode, start: start + match[0].length, end, closed, delimiter };
  }
  return { kind: "expression", tag, attribute, mode, start, end, closed, delimiter };
}

/** Where an unclosed expression ends: the end of the line, or a following tag. */
function endOfUnclosed(text: string, start: number): number {
  const candidates = [text.indexOf("\n", start), text.indexOf("<", start)].filter((index) => index !== -1);
  return candidates.length ? Math.min(...candidates) : text.length;
}

/** Attribute names from `start` to the end of the tag, skipping values. */
function attributesFrom(text: string, start: number): string[] {
  const names: string[] = [];
  const pattern = /\s*([^\s=/>"'<]+)(\s*=\s*("[^"]*"|'[^']*'|[^\s>]*))?/y;
  pattern.lastIndex = start;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    names.push(match[1]!);
  }
  return names;
}

function nameEnd(text: string, start: number): number {
  let index = start;
  while (index < text.length && NAME.test(text[index]!)) {
    index++;
  }
  return index;
}

export interface TrailingChain {
  /** The member chain ending at the cursor, e.g. `book.author.na`; empty when none. */
  readonly chain: string;
  /** Offset (into the prefix) where the word being typed starts. */
  readonly wordStart: number;
  /** Whether the word follows a `.`: complete members of the chain's object. */
  readonly memberAccess: boolean;
  /** Whether the word is a pipe name (`value | na`). */
  readonly pipe: boolean;
  /** Whether the cursor is inside a string literal (nothing to complete). */
  readonly inString: boolean;
}

const IDENTIFIER = /[\w$]/;

/**
 * The member chain that ends at the end of `prefix` (an expression's text up
 * to the cursor): `format(book).au` gives `format(book).au`, `a + b.c` gives
 * `b.c`. Calls and element accesses inside the chain are kept whole.
 */
export function trailingChain(prefix: string): TrailingChain {
  const inString = unclosedQuote(prefix);
  let wordStart = prefix.length;
  while (wordStart > 0 && IDENTIFIER.test(prefix[wordStart - 1]!)) {
    wordStart--;
  }
  let chainStart = wordStart;
  for (;;) {
    let index = chainStart;
    while (index > 0 && /\s/.test(prefix[index - 1]!)) {
      index--;
    }
    if (prefix[index - 1] !== ".") {
      break;
    }
    index--;
    if (prefix[index - 1] === "?") {
      index--;
    }
    while (index > 0 && /\s/.test(prefix[index - 1]!)) {
      index--;
    }
    while (prefix[index - 1] === "!") {
      index--;
    }
    let start = index;
    // Calls and element accesses: `a.b(x)[0].` — walk back over each group and the name before it.
    while (start > 0 && (prefix[start - 1] === ")" || prefix[start - 1] === "]")) {
      const open = matchingOpen(prefix, start - 1);
      if (open < 0) {
        return { chain: "", wordStart, memberAccess: false, pipe: false, inString };
      }
      start = open;
      while (start > 0 && prefix[start - 1] === "!") {
        start--;
      }
    }
    if (start > 0 && (prefix[start - 1] === '"' || prefix[start - 1] === "'")) {
      // A string literal: `'a'.` — its members are string members.
      const quote = prefix[start - 1]!;
      const open = prefix.lastIndexOf(quote, start - 2);
      chainStart = open < 0 ? start : open;
      break;
    }
    let nameStart = start;
    while (nameStart > 0 && IDENTIFIER.test(prefix[nameStart - 1]!)) {
      nameStart--;
    }
    if (nameStart === index && start === index) {
      // Nothing before the dot.
      return { chain: "", wordStart, memberAccess: false, pipe: false, inString };
    }
    chainStart = nameStart;
  }
  let before = wordStart;
  while (before > 0 && /\s/.test(prefix[before - 1]!)) {
    before--;
  }
  const pipe = chainStart === wordStart && prefix[before - 1] === "|" && prefix[before - 2] !== "|";
  return { chain: prefix.slice(chainStart), wordStart, memberAccess: chainStart < wordStart, pipe, inString };
}

/** Index of the bracket opening the one at `close`, or -1. */
function matchingOpen(text: string, close: number): number {
  const pairs: Record<string, string> = { ")": "(", "]": "[" };
  const stack: string[] = [];
  for (let index = close; index >= 0; index--) {
    const char = text[index]!;
    if (char === ")" || char === "]") {
      stack.push(pairs[char]!);
    } else if (char === "(" || char === "[") {
      if (stack.pop() !== char) {
        return -1;
      }
      if (stack.length === 0) {
        return index;
      }
    }
  }
  return -1;
}

/** Whether the text ends inside a string literal. */
function unclosedQuote(text: string): boolean {
  let quote: string | null = null;
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (quote) {
      if (char === "\\") {
        index++;
      } else if (char === quote) {
        quote = null;
      }
    } else if (char === '"' || char === "'" || char === "`") {
      quote = char;
    }
  }
  return quote !== null;
}

/** The end of the identifier at `offset` in `text`. */
export function wordEnd(text: string, offset: number): number {
  let index = offset;
  while (index < text.length && IDENTIFIER.test(text[index]!)) {
    index++;
  }
  return index;
}
