import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";

/** The public landing page: static HTML, with one interactive island. */
@Page({ view: "./home.page.html" })
export class HomePage implements HasHead {
  head(): HeadDefinition {
    return {
      title: "Midas Basics: one project for your site and your app",
      description: "A Midas.js example: static, SEO-friendly pages alongside a single-page application.",
      canonical: "/",
    };
  }
}
