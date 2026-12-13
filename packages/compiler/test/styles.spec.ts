import { describe, expect, it } from "vitest";
import { scopeCss, scopeIdOf } from "../src/styles/scope.js";

const scope = (css: string) => scopeCss(css, "x1");

describe("scoped styles", () => {
  it("scopes the last compound of each selector", () => {
    expect(scope(".title { color: red; }")).toBe(".title[m-x1] { color: red; }");
    expect(scope(".card .title > a, li + li {}")).toBe(".card .title > a[m-x1], li + li[m-x1] {}");
    expect(scope("input[type=\"text\"]:focus {}")).toBe("input[type=\"text\"]:focus[m-x1] {}");
  });

  it("puts the attribute before pseudo-elements", () => {
    expect(scope("a::before { content: \"{\"; }")).toBe("a[m-x1]::before { content: \"{\"; }");
    expect(scope("p:first-line {}")).toBe("p[m-x1]:first-line {}");
  });

  it("maps :host to the host element", () => {
    expect(scope(":host { display: block; }")).toBe("[mh-x1] { display: block; }");
    expect(scope(":host(.active) .title {}")).toBe("[mh-x1].active .title[m-x1] {}");
    expect(scope(":host > p {}")).toBe("[mh-x1] > p[m-x1] {}");
  });

  it("recurses into conditional at-rules and copies the others", () => {
    expect(scope("@media (min-width: 40rem) { .a { x: 1; } }")).toBe("@media (min-width: 40rem) { .a[m-x1] { x: 1; } }");
    expect(scope("@keyframes spin { from { opacity: 0; } to { opacity: 1; } }")).toBe("@keyframes spin { from { opacity: 0; } to { opacity: 1; } }");
    expect(scope("@import url(\"x.css\");\n.a {}")).toBe("@import url(\"x.css\");\n.a[m-x1] {}");
  });

  it("ignores braces and commas inside comments, strings, and :is()", () => {
    expect(scope("/* .a { } */ .b {}")).toBe(".b[m-x1] {}"); // comments in selectors are dropped
    expect(scope(":is(.a, .b) span {}")).toBe(":is(.a, .b) span[m-x1] {}");
  });

  it("derives stable ids from the class and file name", () => {
    expect(scopeIdOf("CardComponent", "/a/card.component.css")).toBe(scopeIdOf("CardComponent", "C:\\b\\card.component.css"));
    expect(scopeIdOf("CardComponent", "card.component.css")).not.toBe(scopeIdOf("ListComponent", "card.component.css"));
    expect(scopeIdOf("CardComponent", "card.component.css")).toMatch(/^[0-9a-z]{6}$/);
  });
});
