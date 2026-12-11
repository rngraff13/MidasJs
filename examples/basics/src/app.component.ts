import { Component, type HasHead, type HeadDefinition } from "@midasjs/core";

/**
 * The root Component. It only hosts the router: each part of the site chooses
 * its own layout (SiteLayout, AppShell) or none at all (LaunchPage).
 */
@Component({ selector: "app-root", view: "./app.component.html" })
export class AppComponent implements HasHead {
  /** Defaults for every page; layouts and Pages override them. */
  head(): HeadDefinition {
    return { title: "Midas Basics", meta: { "og:site_name": "Midas Basics" } };
  }
}
