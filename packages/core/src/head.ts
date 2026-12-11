/**
 * Document head metadata contributed by a root or routed Component through
 * `head()`. `null` and `undefined` values contribute nothing.
 */
export interface HeadDefinition {
  /** `<title>`. Also the default for `og:title`. */
  readonly title?: string | null;
  /** `<meta name="description">`. Also the default for `og:description`. */
  readonly description?: string | null;
  /** `<link rel="canonical">`. Relative URLs are made absolute in static output. Also the default for `og:url`. */
  readonly canonical?: string | null;
  /** `<meta name="robots">`, e.g. `"noindex"` (also excludes the page from the sitemap). */
  readonly robots?: string | null;
  /** Further meta tags. Keys containing `:` (`og:image`) are written as `property`, others as `name`. */
  readonly meta?: Readonly<Record<string, string | null | undefined>>;
  /** JSON-LD objects, each written as `<script type="application/ld+json">`. */
  readonly structuredData?: object | readonly object[] | null;
}

/** Implemented by root and routed Components that describe the document head. */
export interface HasHead {
  /** The head metadata for the current state; called after every check, so it may depend on loaded data. */
  head(): HeadDefinition;
}

/** Something that contributes head metadata, ordered by depth (root first). */
export interface HeadContributor {
  readonly headDepth: number;
  readonly document: Document;
  readHead(): HeadDefinition;
}

interface ResolvedHead {
  title: string | null;
  canonical: string | null;
  /** Key -> content; keys with `:` are `property`, others `name`. */
  readonly meta: Map<string, string>;
  readonly structuredData: object[];
}

const MANAGED = "data-midas-head";

function present(value: string | null | undefined): value is string {
  return value !== null && value !== undefined;
}

/**
 * Keeps `document.head` in sync with the merged `head()` of the current
 * contributors. The document's own tags (from `index.html`) are captured on
 * first use and become the lowest layer.
 */
export class HeadManager {
  private defaults: ResolvedHead | null = null;
  private lastKey: string | null = null;

  constructor(readonly document: Document) {}

  update(definitions: readonly HeadDefinition[]): void {
    const defaults = (this.defaults ??= this.captureDefaults());
    const resolved: ResolvedHead = {
      title: defaults.title,
      canonical: defaults.canonical,
      meta: new Map(defaults.meta),
      structuredData: [...defaults.structuredData],
    };
    const explicit = new Set<string>();
    const setMeta = (key: string, value: string | null | undefined) => {
      if (present(value)) {
        resolved.meta.set(key, value);
        explicit.add(key);
      }
    };
    let titleSet = false;
    let descriptionSet = false;
    let canonicalSet = false;
    for (const definition of definitions) {
      if (present(definition.title)) {
        resolved.title = definition.title;
        titleSet = true;
      }
      if (present(definition.description)) {
        descriptionSet = true;
      }
      if (present(definition.canonical)) {
        resolved.canonical = definition.canonical;
        canonicalSet = true;
      }
      setMeta("description", definition.description);
      setMeta("robots", definition.robots);
      for (const [key, value] of Object.entries(definition.meta ?? {})) {
        setMeta(key, value);
      }
      const data = definition.structuredData;
      if (data) {
        resolved.structuredData.push(...(Array.isArray(data) ? (data as readonly object[]) : [data]));
      }
    }
    // Open Graph defaults follow the effective values unless set explicitly.
    const fill = (key: string, changed: boolean, value: string | null | undefined) => {
      if (!explicit.has(key) && present(value) && (changed || !resolved.meta.has(key))) {
        resolved.meta.set(key, value);
      }
    };
    fill("og:title", titleSet, resolved.title);
    fill("og:description", descriptionSet, resolved.meta.get("description"));
    fill("og:url", canonicalSet, resolved.canonical);

    const key = JSON.stringify([resolved.title, resolved.canonical, [...resolved.meta], resolved.structuredData]);
    if (key === this.lastKey) {
      return;
    }
    this.lastKey = key;
    this.render(resolved);
  }

  private captureDefaults(): ResolvedHead {
    const head = this.document.head;
    const meta = new Map<string, string>();
    const structuredData: object[] = [];
    let canonical: string | null = null;
    for (const element of Array.from(head?.children ?? [])) {
      const tag = element.localName;
      if (tag === "meta") {
        const key = element.getAttribute("property") ?? element.getAttribute("name");
        if (key && key !== "viewport" && key !== "midas-base") {
          meta.set(key, element.getAttribute("content") ?? "");
          element.remove();
        }
      } else if (tag === "link" && element.getAttribute("rel") === "canonical") {
        canonical = element.getAttribute("href");
        element.remove();
      } else if (tag === "script" && element.getAttribute("type") === "application/ld+json") {
        try {
          structuredData.push(JSON.parse(element.textContent ?? "") as object);
          element.remove();
        } catch {
          // Leave malformed JSON-LD untouched.
        }
      }
    }
    return { title: this.document.title || null, canonical, meta, structuredData };
  }

  private render(resolved: ResolvedHead): void {
    const document = this.document;
    const head = document.head;
    if (!head) {
      return;
    }
    for (const element of Array.from(head.querySelectorAll(`[${MANAGED}]`))) {
      element.remove();
    }
    document.title = resolved.title ?? "";
    const add = (element: Element) => {
      element.setAttribute(MANAGED, "");
      head.appendChild(element);
    };
    for (const [key, content] of resolved.meta) {
      const meta = document.createElement("meta");
      meta.setAttribute(key.includes(":") ? "property" : "name", key);
      meta.setAttribute("content", content);
      add(meta);
    }
    if (resolved.canonical !== null) {
      const link = document.createElement("link");
      link.setAttribute("rel", "canonical");
      link.setAttribute("href", resolved.canonical);
      add(link);
    }
    for (const data of resolved.structuredData) {
      const script = document.createElement("script");
      script.setAttribute("type", "application/ld+json");
      script.textContent = JSON.stringify(data).replace(/</g, "\u003c");
      add(script);
    }
  }
}
