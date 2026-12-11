import { Page, type RouteParams } from "@midasjs/core";
import type { DocSection } from "./docs/doc.js";
import { DocPageBase } from "./docs/doc-page-base.component.js";
import { DocsService } from "./docs/docs.service.js";

/** One tutorial chapter, rendered from site/content/tutorial/*.md at build time. */
@Page()
export class ChapterPage extends DocPageBase {
  /** The chapters to render at build time. */
  static paths(): RouteParams[] {
    return DocsService.paths("tutorial");
  }

  readonly section: DocSection = "tutorial";
}
