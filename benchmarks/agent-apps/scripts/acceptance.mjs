// Framework-neutral acceptance tests for SPEC.md. They drive the built app in a
// real browser (installed Chrome, through playwright-core) and find elements only
// by the data-testid attributes the spec requires.
import { readFileSync } from "node:fs";
import { benchDir, path } from "./lib.mjs";

const SEED = JSON.parse(readFileSync(path.join(benchDir, "spec/issues.json"), "utf8"));
const title = (id) => SEED.find((issue) => issue.id === id).title;
/** Seed order on the list: newest first, ties by higher id. */
const SEED_ORDER = ["6", "4", "3", "2", "1", "5"].map(title);
const TIMEOUT = 5000;

class Failure extends Error {}

/** Polls `read` until `accept` holds, or fails with what was last seen. */
async function until(description, read, accept) {
  const deadline = Date.now() + TIMEOUT;
  let last;
  for (;;) {
    try {
      last = await read();
      if (accept(last)) {
        return last;
      }
    } catch (error) {
      last = `error: ${error.message.split("\n")[0]}`;
    }
    if (Date.now() > deadline) {
      throw new Failure(`${description}; last saw ${JSON.stringify(last)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

const text = async (page, id, index = 0) => (await page.getByTestId(id).nth(index).textContent({ timeout: 500 }))?.trim();
const texts = async (page, id) => (await page.getByTestId(id).allTextContents()).map((value) => value.trim());
const visible = (page, id) => page.getByTestId(id).first().isVisible();
const pathname = (page) => new URL(page.url()).pathname.replace(/\/$/, "") || "/";

async function expectText(page, id, expected) {
  await until(`[${id}] should be ${JSON.stringify(expected)}`, () => text(page, id), (value) => value === expected);
}
async function expectTexts(page, id, expected) {
  await until(`[${id}] should be ${JSON.stringify(expected)}`, () => texts(page, id), (value) => JSON.stringify(value) === JSON.stringify(expected));
}
async function expectPath(page, expected) {
  await until(`URL path should be ${expected}`, () => pathname(page), (value) => value === expected);
}
async function expectVisible(page, id, shown = true) {
  await until(`[${id}] should ${shown ? "" : "not "}be visible`, () => visible(page, id), (value) => value === shown);
}
async function click(page, id) {
  await page.getByTestId(id).first().click({ timeout: TIMEOUT });
}

const today = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

/** Each check gets a fresh browser context: empty localStorage. */
export const CHECKS = [
  ["dashboard counts", async (page) => {
    await page.goto("/");
    await expectText(page, "count-open", "3");
    await expectText(page, "count-in-progress", "2");
    await expectText(page, "count-closed", "1");
  }],
  ["navigation without reloads", async (page) => {
    await page.goto("/");
    await expectVisible(page, "nav-issues");
    await page.evaluate(() => (window.__benchMarker = 1));
    for (const [id, target] of [["nav-issues", "/issues"], ["nav-new", "/issues/new"], ["nav-report", "/report"], ["nav-dashboard", "/"]]) {
      await click(page, id);
      await expectPath(page, target);
    }
    await until("the page should not have reloaded", () => page.evaluate(() => window.__benchMarker), (value) => value === 1);
  }],
  ["list order and links", async (page) => {
    await page.goto("/issues");
    await expectTexts(page, "issue-link", SEED_ORDER);
    await expectText(page, "priority-badge", "high");
    await expectText(page, "issue-status", "open");
    await page.getByTestId("issue-link").nth(2).click();
    await expectPath(page, "/issues/3");
  }],
  ["status filters", async (page) => {
    await page.goto("/issues");
    await expectTexts(page, "issue-link", SEED_ORDER);
    await click(page, "filter-in-progress");
    await expectTexts(page, "issue-link", [title("4"), title("3")]);
    await click(page, "filter-closed");
    await expectTexts(page, "issue-link", [title("5")]);
    await click(page, "filter-open");
    await expectTexts(page, "issue-link", [title("6"), title("2"), title("1")]);
    await click(page, "filter-all");
    await expectTexts(page, "issue-link", SEED_ORDER);
  }],
  ["search combines with filters", async (page) => {
    await page.goto("/issues");
    await page.getByTestId("search").fill("PASSWORD");
    await expectTexts(page, "issue-link", [title("6"), title("1")]);
    await click(page, "filter-open");
    await expectTexts(page, "issue-link", [title("6"), title("1")]);
    await click(page, "filter-in-progress");
    await expectTexts(page, "issue-link", []);
    await expectText(page, "empty", "No issues match.");
  }],
  ["new issue validation", async (page) => {
    await page.goto("/issues/new");
    await expectVisible(page, "title");
    await expectVisible(page, "title-error", false);
    await until("submit should start disabled", () => page.getByTestId("submit").isDisabled(), Boolean);
    await until("priority should default to medium", () => page.getByTestId("priority").inputValue(), (value) => value === "medium");
    await page.getByTestId("title").pressSequentially(" ab");
    await expectText(page, "title-error", "Title must be at least 3 characters.");
    await until("submit should stay disabled", () => page.getByTestId("submit").isDisabled(), Boolean);
    await page.getByTestId("title").pressSequentially("c");
    await expectVisible(page, "title-error", false);
    await until("submit should be enabled", () => page.getByTestId("submit").isEnabled(), Boolean);
  }],
  ["create an issue", async (page) => {
    await page.goto("/issues/new");
    await page.getByTestId("title").fill("Broken footer links");
    await page.getByTestId("description").fill("The privacy link 404s.");
    await page.getByTestId("priority").selectOption("high");
    await click(page, "submit");
    await until("should navigate to the new issue", () => pathname(page), (value) => /^\/issues\/[^/]+$/.test(value) && value !== "/issues/new");
    await expectText(page, "detail-title", "Broken footer links");
    await expectText(page, "detail-description", "The privacy link 404s.");
    await expectText(page, "detail-status", "open");
    await expectText(page, "priority-badge", "high");
    await expectText(page, "detail-created", today());
    await click(page, "nav-issues");
    await expectText(page, "issue-link", "Broken footer links");
    await click(page, "nav-dashboard");
    await expectText(page, "count-open", "4");
  }],
  ["issue detail by URL", async (page) => {
    await page.goto("/issues/3");
    await expectText(page, "detail-title", title("3"));
    await expectText(page, "detail-description", "One row per issue, all fields.");
    await expectText(page, "priority-badge", "medium");
    await expectText(page, "detail-status", "in-progress");
    await expectText(page, "detail-created", "Nov 2, 2026");
  }],
  ["status change persists", async (page) => {
    await page.goto("/issues/3");
    await expectText(page, "detail-status", "in-progress");
    await click(page, "status-closed");
    await expectText(page, "detail-status", "closed");
    await page.reload();
    await expectText(page, "detail-status", "closed");
    await click(page, "nav-dashboard");
    await expectText(page, "count-closed", "2");
    await expectText(page, "count-in-progress", "1");
  }],
  ["delete asks first and persists", async (page) => {
    await page.goto("/issues/2");
    await expectText(page, "detail-title", title("2"));
    await expectVisible(page, "confirm-delete", false);
    await click(page, "delete");
    await expectVisible(page, "confirm-delete");
    await click(page, "cancel-delete");
    await expectVisible(page, "confirm-delete", false);
    await expectVisible(page, "cancel-delete", false);
    await expectPath(page, "/issues/2");
    await click(page, "delete");
    await click(page, "confirm-delete");
    await expectPath(page, "/issues");
    await expectTexts(page, "issue-link", SEED_ORDER.filter((name) => name !== title("2")));
    await page.reload();
    await expectTexts(page, "issue-link", SEED_ORDER.filter((name) => name !== title("2")));
  }],
  ["unknown issue", async (page) => {
    await page.goto("/issues/999");
    await expectText(page, "not-found", "Issue not found.");
  }],
  ["report", async (page) => {
    await page.goto("/report");
    await expectPath(page, "/report");
    await expectText(page, "report-closed-pct", "17%");
    await expectText(page, "report-high-active", "3");
  }],
  ["report is guarded", async (page) => {
    const open = SEED.map((issue) => ({ ...issue, status: issue.status === "closed" ? "open" : issue.status }));
    await page.goto("/");
    await expectText(page, "count-open", "3");
    await page.evaluate((issues) => localStorage.setItem("issues", JSON.stringify(issues)), open);
    await page.goto("/report");
    await expectPath(page, "/issues");
    await click(page, "nav-dashboard");
    await expectPath(page, "/");
    await click(page, "nav-report");
    await expectPath(page, "/issues");
  }],
  ["loads saved issues on startup", async (page) => {
    await page.goto("/");
    await expectText(page, "count-open", "3");
    await page.evaluate(() => localStorage.setItem("issues", JSON.stringify([{ id: "a", title: "Saved", description: "", priority: "low", status: "closed", createdAt: "2026-01-05" }])));
    await page.reload();
    await expectText(page, "count-open", "0");
    await expectText(page, "count-closed", "1");
    await page.goto("/report");
    await expectText(page, "report-closed-pct", "100%");
  }],
  ["unknown page", async (page) => {
    await page.goto("/no/such/page");
    await expectVisible(page, "page-not-found");
  }],
];

/** Runs every check against `baseUrl`; returns one result per check. */
export async function acceptance(baseUrl, chrome) {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch(chrome ? { executablePath: chrome, headless: true } : { channel: "chrome", headless: true });
  const results = [];
  try {
    for (const [name, check] of CHECKS) {
      const context = await browser.newContext({ baseURL: baseUrl, locale: "en-US" });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await check(page);
        results.push({ name, ok: true });
      } catch (error) {
        results.push({ name, ok: false, error: error instanceof Failure ? error.message : error.message.split("\n")[0], pageErrors: errors.slice(0, 3) });
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  return results;
}
