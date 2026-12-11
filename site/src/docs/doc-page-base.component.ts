import { AbstractComponent, Input, type HasHead, type HeadDefinition } from "@midasjs/core";
import type { Block, Doc, DocSection } from "./doc.js";
import { DocsService } from "./docs.service.js";

/**
 * A page of documentation rendered from Markdown. Tutorial chapters, guides, and
 * reference pages specialize it by naming their section; they share this view.
 */
@AbstractComponent({ view: "./doc-page-base.component.html" })
export abstract class DocPageBase implements HasHead {
  /** The part of the documentation this page shows; also its URL prefix. */
  abstract readonly section: DocSection;

  @Input() slug = "";

  constructor(readonly docs: DocsService) {}

  get doc(): Doc | undefined {
    return this.docs.find(this.section, this.slug);
  }

  get eyebrow(): string {
    const doc = this.doc;
    if (!doc) {
      return "";
    }
    const count = this.docs.inSection(this.section).length;
    return this.section === "tutorial" ? `Chapter ${doc.number} of ${count}` : this.docs.title(this.section);
  }

  href(doc: Doc): string {
    return `/${doc.section}/${doc.slug}`;
  }

  /** The label above a code block, or "" for none. */
  caption(block: Block): string {
    if (block.kind !== "code") {
      return "";
    }
    switch (block.language) {
      case "mds":
        return "Run the AUI";
      case "bash":
        return "Terminal";
      case "file":
        return block.created ? `${block.path} (new)` : (block.path ?? "");
      case "delete":
        return "Delete these files";
      default:
        return "";
    }
  }

  head(): HeadDefinition {
    const doc = this.doc;
    if (!doc) {
      return { title: "Page not found | Midas.js" };
    }
    return {
      title: `${doc.title} | Midas.js ${this.docs.title(this.section).toLowerCase()}`,
      description: doc.summary,
      canonical: this.href(doc),
      meta: { "og:type": "article" },
    };
  }
}
