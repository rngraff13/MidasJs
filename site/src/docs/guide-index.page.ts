import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import { DocsService } from "./docs.service.js";

@Page({ view: "./guide-index.page.html" })
export class GuideIndexPage implements HasHead {
  constructor(readonly docs: DocsService) {}

  head(): HeadDefinition {
    return { title: "Guide | Midas.js", description: "Guides explain each part of Midas: what it is for, how to use it, and the rules it follows.", canonical: "/guide" };
  }
}
