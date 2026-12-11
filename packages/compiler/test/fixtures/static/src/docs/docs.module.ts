import { Module, Page, Router, type HasHead, type HeadDefinition } from "@midasjs/core";

@Page({ view: "./docs.page.html" })
export class DocsPage implements HasHead {
  head(): HeadDefinition {
    return { title: "Docs", description: "Documentation" };
  }
}

@Router({ routes: [{ path: "", component: DocsPage }] })
export class DocsRouter {}

@Module({ components: [DocsPage], router: DocsRouter })
export class DocsModule {}
