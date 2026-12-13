// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  Application,
  CurrencyPipe,
  DatePipe,
  JsonPipe,
  LowerPipe,
  MidasError,
  NumberPipe,
  PercentPipe,
  UpperPipe,
} from "@midasjs/core";
import { kindOf, pipeMetadata, pipeName } from "@midasjs/core/internal";
import { ClashingModule, Counter, Greeting, PipeHost, PipesModule, ShoutPipe, StampPipe, UnknownPipeHost } from "./fixtures/pipes/pipes.js";

let app: Application | undefined;
afterEach(() => {
  app?.destroy();
  app = undefined;
  document.body.innerHTML = "";
});

function mount<T extends object>(component: new (...args: never[]) => T) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const errors: unknown[] = [];
  app = new Application(PipesModule, { onError: (error) => errors.push(error) });
  const ref = app.mount(component, container);
  const text = (selector: string) => container.querySelector(selector)?.textContent;
  return { app, ref, container, text, errors };
}

describe("pipe declarations", () => {
  it("derive template names from class names", () => {
    expect(pipeName("CurrencyPipe")).toBe("currency");
    expect(pipeName("TimeAgoPipe")).toBe("timeAgo");
    expect(pipeName("URLEncodePipe")).toBe("urlEncode");
    expect(pipeMetadata(ShoutPipe)).toEqual({ name: "shout", pure: true });
    expect(pipeMetadata(StampPipe)).toEqual({ name: "stamp", pure: false });
    expect(pipeMetadata(DatePipe)).toEqual({ name: "date", pure: true });
    expect(pipeMetadata(JsonPipe).pure).toBe(false);
  });

  it("may not reuse a built-in pipe name", () => {
    expect(() => new Application(ClashingModule)).toThrow(expect.objectContaining({ code: "PIPE_NAME_RESERVED" }));
  });
});

describe("built-in pipes", () => {
  it("format with Intl and treat null and undefined as empty", () => {
    expect(new DatePipe().transform("2026-11-08", "long", "en-US")).toBe("November 8, 2026");
    expect(new DatePipe().transform(null)).toBe("");
    expect(new DatePipe().transform("not a date")).toBe("");
    expect(new NumberPipe().transform(1234.5, { maximumFractionDigits: 0 }, "en-US")).toBe("1,235");
    expect(new CurrencyPipe().transform(12, "USD", undefined, "en-US")).toBe("$12.00");
    expect(new PercentPipe().transform(0.25, undefined, "en-US")).toBe("25%");
    expect(new UpperPipe().transform("abc")).toBe("ABC");
    expect(new LowerPipe().transform(undefined)).toBe("");
    expect(new JsonPipe().transform({ a: 1 }, 0)).toBe('{"a":1}');
  });
});

describe("pipes in views", () => {
  it("apply application and built-in pipes, with arguments, chains, partials, and loops", () => {
    const { text, container } = mount(PipeHost);
    expect(text(".shout")).toBe("ADA!");
    expect(text(".args")).toBe("ada?");
    expect(text(".date")).toBe("11/08/2026");
    expect(text(".money")).toBe("€12.50");
    expect(text(".label")).toBe("ADA.");
    expect([...container.querySelectorAll("i")].map((element) => element.textContent)).toEqual(["A!", "B!"]);
  });

  it("re-run pure pipes only when the value or arguments change, impure pipes on every check", () => {
    const { app, ref, text } = mount(PipeHost);
    const counter = app.injector.get(Counter);
    const calls = counter.calls;
    const stamp = text(".stamp");
    ref.instance.tick++;
    app.detectChanges();
    expect(text(".tick")).toBe("1");
    expect(counter.calls).toBe(calls);
    expect(text(".stamp")).not.toBe(stamp);
    ref.instance.name = "grace";
    app.detectChanges();
    expect(text(".shout")).toBe("GRACE!");
    expect(counter.calls).toBeGreaterThan(calls);
  });

  it("reports pipes that are neither built in nor visible to the module", () => {
    const { errors } = (() => {
      try {
        return mount(UnknownPipeHost);
      } catch (error) {
        return { errors: [error] };
      }
    })();
    expect(errors.some((error) => error instanceof MidasError && error.code === "UNKNOWN_PIPE")).toBe(true);
  });
});

describe("models", () => {
  it("are plain data with a Model marker and no runtime role", () => {
    expect(kindOf(Greeting)).toBe("model");
    const greeting = new Greeting("hello there, world", "2026-01-01");
    expect(greeting.long).toBe(true);
  });
});
