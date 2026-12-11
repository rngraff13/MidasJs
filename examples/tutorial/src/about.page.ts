import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";

/** Rendered to static HTML at build time (render: "static"). */
@Page({ view: "./about.page.html" })
export class AboutPage implements HasHead {
  head(): HeadDefinition {
    return {
      title: "About | Reading List",
      description: "The Midas.js tutorial app: a reading list built step by step.",
      canonical: "/about",
    };
  }
}
