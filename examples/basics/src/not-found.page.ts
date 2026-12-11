import { Navigation, Page, type HasHead, type HeadDefinition } from "@midasjs/core";

/** Rendered to 404.html at build time, and by the SPA for unknown URLs. */
@Page({ view: "./not-found.page.html" })
export class NotFoundPage implements HasHead {
  constructor(readonly navigation: Navigation) {}

  head(): HeadDefinition {
    return { title: "Page not found | Midas Basics", robots: "noindex" };
  }
}
