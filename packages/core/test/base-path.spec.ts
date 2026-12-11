// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { Application } from "@midasjs/core";
import { SiteModule, SiteRoot } from "./fixtures/static/site.js";

let app: Application | undefined;
afterEach(() => {
  app?.destroy();
  app = undefined;
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

async function start(url: string, options: ConstructorParameters<typeof Application>[1] = {}) {
  window.history.replaceState(null, "", url);
  const container = document.createElement("div");
  document.body.appendChild(container);
  app = new Application(SiteModule, options);
  app.mount(SiteRoot, container);
  await app.whenStable();
  return { app, container };
}

describe("base path", () => {
  it("reads the base from <meta name=midas-base>, keeping routes and url app-relative", async () => {
    document.head.innerHTML = '<meta name="midas-base" content="/docs/">';
    const { app, container } = await start("/docs/articles/one");
    expect(app.navigation.url).toBe("/articles/one");
    expect(container.querySelector("h1")!.textContent).toBe("Article one");
    expect(container.querySelector("nav a")!.getAttribute("href")).toBe("/docs/app");
    expect(app.navigation.href("/")).toBe("/docs/");
    await app.navigation.navigate("/app");
    expect(window.location.pathname).toBe("/docs/app");
    expect(app.navigation.url).toBe("/app");
  });

  it("accepts an explicit base, which wins over the document", async () => {
    document.head.innerHTML = '<meta name="midas-base" content="/ignored/">';
    const { app } = await start("/site/app", { routing: { base: "/site" } });
    expect(app.navigation.url).toBe("/app");
    expect(app.navigation.href("/articles/two")).toBe("/site/articles/two");
  });

  it("uses no prefix without a base", async () => {
    const { app } = await start("/app");
    expect(app.navigation.href("/app")).toBe("/app");
  });
});
