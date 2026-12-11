import { Component, type HasHead, type HeadDefinition } from "@midasjs/core";

/** The root Component: navigation and the routed Page. */
@Component({ selector: "app-root", view: "./app.component.html" })
export class AppComponent implements HasHead {
  readonly name = "Reading List";

  /** Defaults for every page; Pages override them. */
  head(): HeadDefinition {
    return { title: this.name };
  }
}
