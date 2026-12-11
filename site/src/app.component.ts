import { Component, Navigation, type HasHead, type HeadDefinition } from "@midasjs/core";
import { DocsService } from "./docs/docs.service.js";

/** The site shell: header, sidebar, and the routed page. */
@Component({ selector: "app-root", view: "./app.component.html" })
export class AppComponent implements HasHead {
  constructor(
    readonly navigation: Navigation,
    readonly docs: DocsService,
  ) {}

  /** Defaults for every page; pages override them. */
  head(): HeadDefinition {
    return { title: "Midas.js", meta: { "og:site_name": "Midas.js" } };
  }
}
