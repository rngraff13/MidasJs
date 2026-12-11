import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";

@Page({ view: "./not-found.page.html" })
export class NotFoundPage implements HasHead {
  head(): HeadDefinition {
    return { title: "Page not found", robots: "noindex" };
  }
}
