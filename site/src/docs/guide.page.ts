import { Page, type RouteParams } from "@midasjs/core";
import type { DocSection } from "./doc.js";
import { DocPageBase } from "./doc-page-base.component.js";
import { DocsService } from "./docs.service.js";

/** A guide page, rendered from site/content/guide/*.md at build time. */
@Page()
export class GuidePage extends DocPageBase {
  /** Parameter values to render at build time for '/guide/:slug'. */
  static paths(): RouteParams[] {
    return DocsService.paths("guide");
  }

  readonly section: DocSection = "guide";
}
