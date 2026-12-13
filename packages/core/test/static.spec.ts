// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Application, MidasError, Navigation } from "@midasjs/core";
import { componentMetadata, pageSelector } from "@midasjs/core/internal";
import { beginStaticRender, bootIslands, endStaticRender, NOT_FOUND_URL, planStaticRoutes } from "@midasjs/core/internal";
import {
  ArticlePage,
  GuardedModule,
  HomePage,
  LayoutModule,
  LayoutRoot,
  LikeButton,
  MissingPathsModule,
  SiteModule,
  SiteRoot,
  WidgetsModule,
} from "./fixtures/static/site.js";

let app: Application | undefined;
let errors: unknown[];

async function start(url = "/") {
  window.history.replaceState(null, "", url);
  const container = document.createElement("div");
  document.body.appendChild(container);
  errors = [];
  const application = new Application(SiteModule, { onError: (error) => errors.push(error) });
  app = application;
  application.mount(SiteRoot, container);
  await application.whenStable();
  const navigation = application.injector.get(Navigation);
  const go = async (target: string) => {
    await navigation.navigate(target);
    await application.whenStable();
  };
  return { app: application, container, navigation, go };
}

const headTags = () =>
  [...document.head.querySelectorAll("[data-midas-head]")].map((element) =>
    element.localName === "meta"
      ? `${element.getAttribute("name") ?? element.getAttribute("property")}=${element.getAttribute("content")}`
      : element.localName === "link"
        ? `canonical=${element.getAttribute("href")}`
        : `ld=${element.textContent}`,
  );

beforeEach(() => {
  document.head.innerHTML = '<title>Original</title><meta name="description" content="Default description"><meta name="viewport" content="width=device-width">';
});
afterEach(() => {
  app?.destroy();
  app = undefined;
  endStaticRender();
  document.body.innerHTML = "";
});

describe("@Page", () => {
  it("is a Component with a selector derived from its class name", () => {
    expect(pageSelector("PricingPage")).toBe("pricing-page");
    expect(pageSelector("FAQPage")).toBe("faq-page");
    expect(pageSelector("About")).toBe("about-page");
    expect(componentMetadata(HomePage)).toMatchObject({ page: true, selector: "home-page" });
    expect(componentMetadata(ArticlePage)).toMatchObject({ page: true, selector: "article-view" });
    expect(componentMetadata(LikeButton).page).toBe(false);
  });

  it("cannot be placed by element tag", async () => {
    const { go } = await start("/");
    await go("/placer");
    expect(errors.some((error) => error instanceof MidasError && error.code === "PAGE_USED_AS_ELEMENT")).toBe(true);
  });
});

describe("head()", () => {
  it("merges root and routed contributions over the document's own tags", async () => {
    await start("/");
    expect(document.title).toBe("Home | Site");
    expect(headTags()).toEqual([
      "description=Welcome",
      "og:site_name=Site",
      "og:title=Home | Site",
      "og:description=Welcome",
      "og:url=/",
      "canonical=/",
      'ld={"@type":"WebSite"}',
    ]);
    expect(document.head.querySelector('meta[name="viewport"]')).not.toBeNull();
  });

  it("follows navigation, including data loaded asynchronously, and restores defaults", async () => {
    const { go } = await start("/");
    await go("/articles/one");
    expect(document.title).toBe("Article one");
    expect(headTags()).toContain('ld={"@type":"Article"}');
    expect(headTags()).toContain("description=Default description");
    await go("/app");
    expect(document.title).toBe("Site");
    expect(headTags()).toEqual(["description=Default description", "og:site_name=Site", "og:title=Site", "og:description=Default description", 'ld={"@type":"WebSite"}']);
  });
});

describe("planStaticRoutes", () => {
  it("lists static URLs across lazy modules and static paths(), plus SPA shell paths", async () => {
    const plan = await planStaticRoutes(SiteModule);
    expect(plan.pages.map((page) => page.url)).toEqual(["/", "/islands", "/articles/one", "/articles/two%20words", "/docs", "/docs/guide", NOT_FOUND_URL]);
    expect(plan.pages.find((page) => page.url === NOT_FOUND_URL)?.notFound).toBe(true);
    expect(plan.spaPaths).toEqual(["/bad", "/app", "/placer"]);
  });

  it("requires static paths() for parameterized static routes", async () => {
    await expect(planStaticRoutes(MissingPathsModule)).rejects.toMatchObject({ code: "STATIC_PATHS_MISSING" });
  });

  it("rejects guarded static routes", async () => {
    await expect(planStaticRoutes(GuardedModule)).rejects.toMatchObject({ code: "STATIC_ROUTE_GUARDED" });
  });
});

describe("layouts", () => {
  it("lets static pages use their own layout, or none, separate from the application's", async () => {
    const plan = await planStaticRoutes(LayoutModule);
    expect(plan.pages.map((page) => page.url)).toEqual(["/about", "/solo"]);
    expect(plan.spaPaths).toEqual(["/workspace"]);

    window.history.replaceState(null, "", "/about");
    const container = document.createElement("div");
    document.body.appendChild(container);
    app = new Application(LayoutModule);
    app.mount(LayoutRoot, container);
    await app.whenStable();
    const navigation = app.injector.get(Navigation);
    const view = () => [container.querySelector(".layout")?.textContent ?? "(no layout)", container.querySelector("h1")?.textContent];
    expect(view()).toEqual(["marketing", "About"]);
    await navigation.navigate("/workspace");
    await app.whenStable();
    expect(view()).toEqual(["workspace", "Workspace"]);
    await navigation.navigate("/solo");
    await app.whenStable();
    expect(view()).toEqual(["(no layout)", "Solo"]);
  });
});

describe("islands", () => {
  it("records island inputs on host elements during static rendering only", async () => {
    const state = beginStaticRender();
    const { container } = await start("/islands");
    const hosts = [...container.querySelectorAll("like-button")];
    expect(hosts[0]!.getAttribute("data-midas-island")).toBe("");
    expect(JSON.parse(hosts[0]!.getAttribute("data-midas-inputs")!)).toEqual({ label: "Heart" });
    expect(hosts[1]!.hasAttribute("data-midas-island")).toBe(false);
    expect(state.applications).toContain(app);
    expect(state.islands.get("like-button")).toEqual({ component: LikeButton, module: WidgetsModule });
    endStaticRender();

    app!.destroy();
    app = undefined;
    const { container: spa } = await start("/islands");
    expect(spa.querySelector("like-button")!.hasAttribute("data-midas-island")).toBe(false);
  });

  it("rejects inputs that cannot be serialized", async () => {
    const state = beginStaticRender();
    await start("/bad");
    expect(state.errors.some((error) => error instanceof MidasError && error.code === "ISLAND_INPUT_NOT_SERIALIZABLE")).toBe(true);
  });

  it("boots islands as small applications rooted at their declaring module", async () => {
    document.body.innerHTML = '<like-button data-midas-island data-midas-inputs=\'{"label":"Star"}\'><button>stale</button></like-button>';
    const [island] = bootIslands([[LikeButton, WidgetsModule]]);
    app = island;
    const host = document.querySelector("like-button")!;
    expect(host.hasAttribute("data-midas-island")).toBe(false);
    expect(host.querySelector("button")!.textContent).toBe("Star 0");
    host.querySelector("button")!.click();
    await island!.whenStable();
    expect(host.querySelector("button")!.textContent).toBe("Star 1");
    // Without a router, links inside islands are ordinary links.
    let prevented: boolean | undefined;
    document.addEventListener("click", (event) => {
      prevented = event.defaultPrevented;
      event.preventDefault(); // keep jsdom from attempting the navigation
    }, { once: true });
    host.querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    expect(prevented).toBe(false);
    expect(island!.navigation.started).toBe(false);
  });
});
