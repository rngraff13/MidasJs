import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";

@Page({ view: "./about.page.html" })
export class AboutPage implements HasHead {
  head(): HeadDefinition {
    return { title: "About this site | Midas.js", description: "How the Midas.js documentation site is built.", canonical: "/about" };
  }
}
