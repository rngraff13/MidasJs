import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import { DocsService } from "./docs.service.js";

@Page({ view: "./reference-index.page.html" })
export class ReferenceIndexPage implements HasHead {
  constructor(readonly docs: DocsService) {}

  head(): HeadDefinition {
    return { title: "Reference | Midas.js", description: "The details: template syntax, configuration, project structure, every export of @midasjs/core, and every mds command.", canonical: "/reference" };
  }
}
