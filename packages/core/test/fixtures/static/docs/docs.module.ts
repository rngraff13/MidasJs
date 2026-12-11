import { Module, Page, Router } from "@midasjs/core";

@Page({ view: "../page.html" })
export class DocsIndexPage {
  readonly title = "Docs";
}

@Page({ view: "../page.html" })
export class DocsGuidePage {
  readonly title = "Guide";
}

@Router({ routes: [{ path: "", component: DocsIndexPage }, { path: "guide", component: DocsGuidePage }] })
export class DocsRouter {}

@Module({ components: [DocsIndexPage, DocsGuidePage], router: DocsRouter })
export class DocsModule {}
