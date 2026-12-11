import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";

/** A standalone landing page: no layout, its own markup, and only the shared footer partial. */
@Page({ view: "./launch.page.html" })
export class LaunchPage implements HasHead {
  head(): HeadDefinition {
    return {
      title: "Launch week | Midas Basics",
      description: "A standalone campaign page with its own design, outside the site layout.",
      canonical: "/launch",
    };
  }
}
