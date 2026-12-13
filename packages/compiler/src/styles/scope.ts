/**
 * Scoped component styles. A Component's `styles` file is rewritten so its
 * rules match only elements of that Component's view:
 *
 *   .title { }          ->  .title[m-abc123] { }
 *   .card .title { }    ->  .card .title[m-abc123] { }
 *   a::before { }       ->  a[m-abc123]::before { }
 *   :host { }           ->  [mh-abc123] { }
 *   :host(.active) b { } -> [mh-abc123].active b[m-abc123] { }
 *
 * The runtime puts `m-<id>` on every element the view creates (including
 * Partial Views placed in it and the host elements of child Components) and
 * `mh-<id>` on the Component's own host element. Only the last compound of a
 * selector is scoped, so ancestors outside the Component may still match.
 */

/** The content attribute name for a scope id. */
export function contentAttribute(id: string): string {
  return `m-${id}`;
}

/** The host attribute name for a scope id. */
export function hostAttribute(id: string): string {
  return `mh-${id}`;
}

/** A short, stable scope id for one Component's styles file. */
export function scopeIdOf(entityName: string, stylesFile: string): string {
  const key = `${entityName}|${stylesFile.replace(/\\/g, "/").split("/").pop()}`;
  let hash = 2166136261;
  for (let index = 0; index < key.length; index++) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).padStart(6, "0").slice(0, 6);
}

/** At-rules whose blocks contain rules to scope. Others (`@keyframes`, `@font-face`, ...) are copied. */
const NESTING_AT_RULES = new Set(["media", "supports", "container", "layer", "document", "scope", "starting-style"]);

export function scopeCss(css: string, id: string): string {
  return new CssScoper(css, id).run();
}

class CssScoper {
  private index = 0;

  constructor(
    private readonly css: string,
    private readonly id: string,
  ) {}

  run(): string {
    return this.block(false);
  }

  /** Reads rules until the end, or until the closing `}` of the enclosing block. */
  private block(nested: boolean): string {
    let output = "";
    while (this.index < this.css.length) {
      const prelude = this.readUntil("{;}");
      const stop = this.css[this.index];
      if (stop === undefined) {
        output += prelude;
        break;
      }
      if (stop === "}") {
        output += prelude;
        if (nested) {
          this.index++;
          return `${output}}`;
        }
        output += "}";
        this.index++;
        continue;
      }
      if (stop === ";") {
        // Statement at-rules (`@import`, `@charset`, `@layer a, b;`) and stray text.
        output += `${prelude};`;
        this.index++;
        continue;
      }
      this.index++; // `{`
      const trimmed = prelude.trim();
      if (trimmed.startsWith("@")) {
        const name = /^@([\w-]+)/.exec(trimmed)?.[1]?.toLowerCase() ?? "";
        output += NESTING_AT_RULES.has(name) ? `${prelude}{${this.block(true)}` : `${prelude}{${this.raw()}`;
      } else {
        const leading = /^\s*/.exec(prelude)![0];
        output += `${leading}${this.selectors(trimmed)} {${this.raw()}`;
      }
    }
    return output;
  }

  /** Copies a block's contents verbatim, through its closing brace. */
  private raw(): string {
    let depth = 1;
    const start = this.index;
    while (this.index < this.css.length && depth > 0) {
      const char = this.css[this.index]!;
      if (char === "/" && this.css[this.index + 1] === "*") {
        this.skipComment();
        continue;
      }
      if (char === '"' || char === "'") {
        this.skipString(char);
        continue;
      }
      if (char === "{") depth++;
      if (char === "}") depth--;
      this.index++;
    }
    return this.css.slice(start, this.index);
  }

  /** Text up to (not including) one of `stops` at depth 0, skipping comments and strings. */
  private readUntil(stops: string): string {
    const start = this.index;
    let parens = 0;
    while (this.index < this.css.length) {
      const char = this.css[this.index]!;
      if (char === "/" && this.css[this.index + 1] === "*") {
        this.skipComment();
        continue;
      }
      if (char === '"' || char === "'") {
        this.skipString(char);
        continue;
      }
      if (char === "(") parens++;
      if (char === ")") parens--;
      if (parens === 0 && stops.includes(char)) {
        break;
      }
      this.index++;
    }
    return this.css.slice(start, this.index);
  }

  private skipComment(): void {
    const end = this.css.indexOf("*/", this.index + 2);
    this.index = end === -1 ? this.css.length : end + 2;
  }

  private skipString(quote: string): void {
    this.index++;
    while (this.index < this.css.length && this.css[this.index] !== quote) {
      this.index += this.css[this.index] === "\\" ? 2 : 1;
    }
    this.index++;
  }

  private selectors(list: string): string {
    const cleaned = list.replace(/\/\*[\s\S]*?\*\//g, "");
    return splitTopLevel(cleaned, ",")
      .map((selector) => scopeSelector(selector.trim(), this.id))
      .join(", ");
  }
}

/** Splits on `separator` outside parentheses, brackets, and strings. */
function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (quote) {
      if (char === "\\") index++;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth--;
    else if (depth === 0 && char === separator) {
      parts.push(text.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/** Splits a selector into compounds and the combinators between them. */
function compounds(selector: string): Array<{ compound: string; combinator: string }> {
  const result: Array<{ compound: string; combinator: string }> = [];
  let depth = 0;
  let quote: string | null = null;
  let current = "";
  let index = 0;
  const push = (combinator: string) => {
    result.push({ compound: current, combinator });
    current = "";
  };
  while (index < selector.length) {
    const char = selector[index]!;
    if (quote) {
      current += char;
      if (char === "\\") {
        current += selector[++index] ?? "";
      } else if (char === quote) {
        quote = null;
      }
      index++;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    if (char === "(" || char === "[") depth++;
    if (char === ")" || char === "]") depth--;
    if (depth === 0 && /[\s>+~]/.test(char)) {
      let combinator = "";
      while (index < selector.length && /[\s>+~]/.test(selector[index]!)) {
        combinator += selector[index];
        index++;
      }
      const symbol = combinator.trim();
      if (current) {
        push(symbol ? ` ${symbol} ` : " ");
      } else if (result.length) {
        result[result.length - 1]!.combinator = symbol ? ` ${symbol} ` : " ";
      }
      continue;
    }
    current += char;
    index++;
  }
  if (current) push("");
  return result;
}

function scopeSelector(selector: string, id: string): string {
  if (!selector) {
    return selector;
  }
  const content = `[${contentAttribute(id)}]`;
  const host = `[${hostAttribute(id)}]`;
  const parts = compounds(selector);
  const last = parts.length - 1;
  return parts
    .map(({ compound, combinator }, index) => {
      let rewritten = rewriteHost(compound, host);
      if (index === last && rewritten === compound) {
        rewritten = withAttribute(compound, content);
      }
      return rewritten + combinator;
    })
    .join("");
}

/** `:host` -> `[mh-id]`, `:host(.x)` -> `[mh-id].x`. Returns the compound unchanged when it has no `:host`. */
function rewriteHost(compound: string, host: string): string {
  if (!compound.startsWith(":host")) {
    return compound;
  }
  const rest = compound.slice(":host".length);
  if (rest.startsWith("(")) {
    let depth = 0;
    for (let index = 0; index < rest.length; index++) {
      if (rest[index] === "(") depth++;
      if (rest[index] === ")" && --depth === 0) {
        return `${host}${rest.slice(1, index)}${rest.slice(index + 1)}`;
      }
    }
  }
  return `${host}${rest}`;
}

/** Inserts the attribute before any pseudo-element (`::before`) of a compound. */
function withAttribute(compound: string, attribute: string): string {
  const pseudoElement = compound.search(/::|:(before|after|first-line|first-letter)\b/);
  return pseudoElement === -1 ? `${compound}${attribute}` : `${compound.slice(0, pseudoElement)}${attribute}${compound.slice(pseudoElement)}`;
}
