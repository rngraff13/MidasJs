import { Page, type RouteParams } from "@midasjs/core";
import type { DocSection } from "./doc.js";
import { DocPageBase } from "./doc-page-base.component.js";
import { DocsService } from "./docs.service.js";

/** A reference page, rendered from site/content/reference/*.md at build time. */
@Page()
export class ReferencePage extends DocPageBase {
  /** Parameter values to render at build time for '/reference/:slug'. */
  static paths(): RouteParams[] {
    return DocsService.paths("reference");
  }

  readonly section: DocSection = "reference";
}
