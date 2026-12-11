import { Component, Navigation, type HasHead, type HeadDefinition } from "@midasjs/core";

/** Layout for the public site: marketing header and footer around the routed Page. */
@Component({ selector: "site-layout", view: "./site-layout.component.html" })
export class SiteLayoutComponent implements HasHead {
  constructor(readonly navigation: Navigation) {}

  head(): HeadDefinition {
    return { meta: { "og:type": "website" } };
  }
}
