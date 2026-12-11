import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import { DocsService } from "./docs/docs.service.js";

@Page({ view: "./tutorial.page.html" })
export class TutorialPage implements HasHead {
  constructor(readonly docs: DocsService) {}

  head(): HeadDefinition {
    return {
      title: "Tutorial | Midas.js",
      description: "Build a reading-list app with Midas.js, step by step, with the mds AUI doing the wiring.",
      canonical: "/tutorial",
    };
  }
}
