import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";

@Page({ view: "./home.page.html" })
export class HomePage implements HasHead {
  head(): HeadDefinition {
    return {
      title: "Midas.js: a frontend framework for humans and coding agents",
      description: "An opinionated, TypeScript-first, object-oriented frontend framework whose architecture coding agents can inspect and change through the mds AUI.",
      canonical: "/",
    };
  }
}
