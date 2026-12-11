// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Application, MidasError, Navigation } from "@midasjs/core";
import { matchRoutes, splitPath } from "@midasjs/core/routing";
import { AppModule, SessionService, ShellComponent } from "./fixtures/routing/app.js";

let app: Application | undefined;
let errors: unknown[];

async function start(url = "/") {
  window.history.replaceState(null, "", url);
  const container = document.createElement("div");
  document.body.appendChild(container);
  errors = [];
  const application = new Application(AppModule, { onError: (error) => errors.push(error) });
  app = application;
  const ref = application.mount(ShellComponent, container);
  await application.whenStable();
  const navigation = application.injector.get(Navigation);
  const heading = () => [...container.querySelectorAll("h1")].map((h1) => h1.textContent);
  const go = async (target: string) => {
    const result = await navigation.navigate(target);
    await application.whenStable();
    return result;
  };
  return { app: application, ref, container, navigation, heading, go, session: application.injector.get(SessionService) };
}

beforeEach(() => window.history.replaceState(null, "", "/"));
afterEach(() => {
  app?.destroy();
  app = undefined;
  document.body.innerHTML = "";
});

describe("route matching", () => {
  const children = (route: { children?: unknown[] }) => (route.children as never) ?? null;
  const routes = [
    { path: "users/:id", children: [{ path: "" }, { path: "edit" }] },
    { path: "users" },
    { path: "**" },
  ];

  it("matches depth-first with parameters and index children", () => {
    const result = matchRoutes(routes, splitPath("/users/42"), children);
    expect(result.kind).toBe("matched");
    expect(result.kind === "matched" && result.chain.map((entry) => [entry.route.path, entry.params])).toEqual([
      ["users/:id", { id: "42" }],
      ["", {}],
    ]);
  });

  it("backtracks when children do not match, then falls through to wildcards", () => {
    const result = matchRoutes(routes, splitPath("/users/42/delete"), children);
    expect(result.kind === "matched" && result.chain.map((entry) => entry.route.path)).toEqual(["**"]);
  });

  it("decodes parameters and reports lazy routes that need loading", () => {
    const lazy = [{ path: "docs/:slug", lazy: true }];
    const result = matchRoutes(lazy, splitPath("/docs/a%20b"), () => "unloaded");
    expect(result).toMatchObject({ kind: "load", chain: [{ params: { slug: "a b" } }] });
  });
});

describe("navigation", () => {
  it("performs the initial navigation from the current URL", async () => {
    const { heading } = await start("/users/3");
    expect(heading()[0]).toMatch(/^user 3 #\d+$/);
    expect(window.location.pathname).toBe("/users/3");
  });

  it("delivers path parameters as inputs and recreates the component when they change", async () => {
    const { heading, go } = await start("/users/1");
    const first = heading()[0]!;
    await go("/users/2");
    const second = heading()[0]!;
    expect(first).toMatch(/^user 1 #(\d+)$/);
    expect(second).toMatch(/^user 2 #(\d+)$/);
    expect(Number(second.split("#")[1])).toBe(Number(first.split("#")[1]) + 1);
  });

  it("navigates on plain link clicks, sets href, and tracks active links", async () => {
    const { app, container, heading, navigation } = await start();
    const link = container.querySelector<HTMLAnchorElement>("a.user")!;
    expect(link.getAttribute("href")).toBe("/users/7");
    link.click();
    await app.whenStable();
    expect(navigation.url).toBe("/users/7");
    expect(heading()[0]).toMatch(/^user 7/);
    expect(window.location.pathname).toBe("/users/7");
    expect(link.classList.contains("active")).toBe(true);
  });

  it("leaves modified clicks and target=_blank links to the browser", async () => {
    const { app, container, navigation } = await start();
    container.querySelector<HTMLAnchorElement>("a.user")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
    container.querySelector<HTMLAnchorElement>("a.external")!.click();
    await app.whenStable();
    expect(navigation.url).toBe("/");
  });

  it("renders nested children into nested outlets and keeps the shell", async () => {
    const { app, container, heading, go } = await start("/settings");
    expect(heading()).toEqual(["settings", "profile"]);
    const shell = container.querySelector("settings-shell");
    await go("/settings/security?x=1");
    expect(heading()).toEqual(["sign-in"]); // guarded: redirected
    const { session } = { session: app.injector.get(SessionService) };
    session.signedIn = true;
    await go("/settings/security");
    expect(heading()).toEqual(["settings", "security"]);
    await go("/settings");
    expect(container.querySelector("settings-shell")).not.toBe(shell); // shell was destroyed by the redirect
    expect(heading()).toEqual(["settings", "profile"]);
  });

  it("reuses unchanged ancestors when only a child changes", async () => {
    const { app, container, go } = await start("/settings");
    app.injector.get(SessionService).signedIn = true;
    const shell = container.querySelector("settings-shell");
    await go("/settings/security");
    expect(container.querySelector("settings-shell")).toBe(shell);
  });

  it("redirects through guards with replaceState and passes context", async () => {
    const { heading, session, go } = await start();
    const length = window.history.length;
    await go("/admin");
    expect(heading()).toEqual(["sign-in"]);
    expect(window.location.pathname).toBe("/sign-in");
    expect(window.history.length).toBe(length);
    expect(session.log).toEqual(["guard /admin"]);
  });

  it("cancels navigation when a guard returns false", async () => {
    const { heading, go, navigation } = await start("/users/9");
    expect(await go("/blocked")).toBe(false);
    expect(navigation.url).toBe("/users/9");
    expect(heading()[0]).toMatch(/^user 9/);
  });

  it("renders the wildcard route for unknown URLs", async () => {
    const { heading } = await start("/nope/nothing");
    expect(heading()).toEqual(["not-found"]);
  });

  it("responds to browser back navigation", async () => {
    const { app, heading, go } = await start("/users/1");
    await go("/sign-in");
    const popped = new Promise((resolve) => window.addEventListener("popstate", resolve, { once: true }));
    window.history.back();
    await popped;
    await app.whenStable();
    expect(heading()[0]).toMatch(/^user 1/);
  });
});

describe("lazy modules", () => {
  it("loads a module after its guard passes, with its own injector", async () => {
    const { heading, session, go } = await start();
    session.signedIn = true;
    expect(await go("/admin")).toBe(true);
    expect(heading()).toEqual(["admin service (true)"]);
  });

  it("supports nested lazy loading; nested modules see parent module services", async () => {
    const { heading, session, go } = await start();
    session.signedIn = true;
    await go("/admin/reports");
    expect(heading()).toEqual(["reports via admin service"]);
  });

  it("keeps lazy module services out of the application injector", async () => {
    const { app, session, go } = await start();
    session.signedIn = true;
    await go("/admin");
    const { AdminService } = await import("./fixtures/routing/admin/admin.module.js");
    let error: unknown;
    try {
      app.injector.get(AdminService);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(MidasError);
    expect((error as MidasError).code).toBe("SERVICE_NOT_REGISTERED");
  });
});
