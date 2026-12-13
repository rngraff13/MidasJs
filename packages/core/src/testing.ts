import { Application, mountPrepared, type ApplicationOptions } from "./application.js";
import { MidasError } from "./errors.js";
import type { Token, Type } from "./types.js";
import type { ComponentHost, ComponentRef } from "./view/component-host.js";

/**
 * The Midas testing API: mount a Component, or start a whole application, in a
 * DOM (for example Vitest's jsdom environment), act on it, and read the result.
 *
 *   const counter = new ComponentTester(CounterComponent, { module: SharedModule });
 *   counter.click("button");
 *   expect(counter.text(".value")).toBe("1");
 *   counter.destroy();
 */

/** `[Service, fake]` pairs. A fake replaces the service everywhere, registered or not. */
export type Replacements = ReadonlyArray<readonly [Token, object]>;

function requireDocument(): Document {
  if (typeof document === "undefined") {
    throw new MidasError(
      "TESTER_NEEDS_DOM",
      "The Midas testers need a DOM. With Vitest, add `// @vitest-environment jsdom` at the top of the test file.",
      {},
    );
  }
  return document;
}

/**
 * Shared behavior of the testers: queries, user actions that update the view,
 * and error reporting. Errors thrown by event handlers, lifecycle hooks, or
 * navigation make the action (or `settle()`) that caused them throw.
 */
export abstract class Tester {
  /** The application under test. */
  readonly app: Application;
  /** The element everything is rendered into; attached to `document.body`. */
  readonly container: HTMLElement;
  private readonly errors: unknown[] = [];

  protected constructor(rootModule: Type, setup: TesterSetup, options: ApplicationOptions) {
    const document = requireDocument();
    this.container = document.createElement("div");
    document.body.appendChild(this.container);
    this.app = new Application(rootModule, { ...options, onError: (error) => this.errors.push(error) });
    for (const service of setup.services ?? []) {
      this.app.injector.addProvider(service);
    }
    for (const [token, fake] of setup.replace ?? []) {
      this.app.injector.replace(token, fake);
    }
  }

  /** The first element matching `selector`, or `null`. */
  query<E extends Element = HTMLElement>(selector: string): E | null {
    return this.container.querySelector<E>(selector);
  }

  /** The first element matching `selector`; throws when there is none. */
  get<E extends Element = HTMLElement>(selector: string): E {
    const element = this.query<E>(selector);
    if (!element) {
      throw new MidasError("ELEMENT_NOT_FOUND", `No element matches '${selector}'.`, { selector });
    }
    return element;
  }

  /** Every element matching `selector`. */
  queryAll<E extends Element = HTMLElement>(selector: string): E[] {
    return [...this.container.querySelectorAll<E>(selector)];
  }

  /** The trimmed text of the first element matching `selector`, or of everything rendered. */
  text(selector?: string): string {
    return ((selector ? this.get(selector) : this.container).textContent ?? "").trim();
  }

  /** Clicks the element (or the first match of a selector), then updates the view. */
  click(target: string | Element): void {
    this.resolve(target).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    this.detectChanges();
  }

  /**
   * Enters `value` into an `<input>`, `<textarea>`, or `<select>` as a user
   * would (`input` then `change` events), then updates the view.
   */
  type(target: string | Element, value: string): void {
    const element = this.resolve(target) as HTMLInputElement;
    element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    this.detectChanges();
  }

  /** Checks or unchecks a checkbox or radio button, then updates the view. */
  check(target: string | Element, checked = true): void {
    const element = this.resolve(target) as HTMLInputElement;
    element.checked = checked;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    this.detectChanges();
  }

  /**
   * Chooses an option of a `<select>` by its visible text, its `value`, or its
   * index, dispatches `change`, then updates the view.
   */
  select(target: string | Element, option: string | number): void {
    const element = this.resolve(target) as HTMLSelectElement;
    const options = [...element.options];
    const index = typeof option === "number" ? option : options.findIndex((item) => item.text.trim() === option || item.value === option);
    if (index < 0 || index >= options.length) {
      throw new MidasError("OPTION_NOT_FOUND", `No option ${JSON.stringify(option)} in the <select>; options: ${options.map((item) => JSON.stringify(item.text.trim())).join(", ")}.`, {
        option: String(option),
      });
    }
    element.selectedIndex = index;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    this.detectChanges();
  }

  /** Dispatches an event (an `Event`, or a name such as `"blur"`) on the element, then updates the view. */
  dispatch(target: string | Element, event: Event | string): void {
    this.resolve(target).dispatchEvent(typeof event === "string" ? new Event(event, { bubbles: true }) : event);
    this.detectChanges();
  }

  /** Checks the view for changes now. */
  detectChanges(): void {
    this.app.detectChanges();
    this.throwReportedError();
  }

  /**
   * Waits until pending work has finished (async lifecycle hooks, navigation,
   * awaited promises) and the view is up to date. Await it after actions that
   * start async work.
   */
  async settle(): Promise<void> {
    await this.app.whenStable();
    this.app.detectChanges();
    this.throwReportedError();
  }

  /** Destroys the application and removes the container. */
  destroy(): void {
    this.app.destroy();
    this.container.remove();
  }

  private resolve(target: string | Element): Element {
    return typeof target === "string" ? this.get<Element>(target) : target;
  }

  private throwReportedError(): void {
    const error = this.errors.shift();
    this.errors.length = 0;
    if (error !== undefined) {
      throw error;
    }
  }
}

/** Services for the application under test. */
export interface TesterSetup {
  /**
   * Real services to register as the root module would, for example services
   * that a lazily loaded module's Components get from the application.
   */
  readonly services?: readonly Type[];
  /** Services to replace with fakes: `[[BookService, fakeBooks]]`. */
  readonly replace?: Replacements;
}

export interface ComponentTesterOptions<T extends object> extends TesterSetup {
  /** A module that declares the Component, or imports a module that exports it. */
  readonly module: Type;
  /** Initial input values, set before `onInit()`. */
  readonly inputs?: Partial<T>;
}

/** Mounts one Component with its module. */
export class ComponentTester<T extends object> extends Tester {
  private readonly ref: ComponentRef<T>;
  private readonly host: ComponentHost<T>;

  constructor(component: Type<T>, options: ComponentTesterOptions<T>) {
    super(options.module, options, {});
    let host: ComponentHost<T> | null = null;
    this.ref = mountPrepared(this.app, component, this.container, (created) => {
      host = created;
      for (const [name, value] of Object.entries(options.inputs ?? {})) {
        created.setInput(name, value);
      }
    });
    this.host = host!;
    this.detectChanges();
  }

  /** The Component instance. */
  get instance(): T {
    return this.ref.instance;
  }

  /** The Component's host element. */
  get element(): Element {
    return this.ref.hostElement;
  }

  /** Sets inputs as a parent binding would (so `onChanges()` runs), then updates the view. */
  setInputs(inputs: Partial<T>): void {
    for (const [name, value] of Object.entries(inputs)) {
      this.host.setInput(name, value);
    }
    this.detectChanges();
  }
}

export interface AppTesterOptions extends TesterSetup {
  /** The URL to start at. Defaults to `/`. */
  readonly url?: string;
  /** Routing options, as for `new Application(...)`. */
  readonly routing?: ApplicationOptions["routing"];
}

/** Starts a whole application at a URL, with routing. */
export class AppTester<T extends object = object> extends Tester {
  private readonly ref: ComponentRef<T>;

  private constructor(rootModule: Type, rootComponent: Type<T>, options: AppTesterOptions) {
    super(rootModule, options, options.routing ? { routing: options.routing } : {});
    const url = options.url ?? "/";
    const window = this.container.ownerDocument.defaultView!;
    if (options.routing?.mode === "hash") {
      window.history.replaceState(null, "", `#${url}`);
    } else {
      window.history.replaceState(null, "", url);
    }
    this.ref = this.app.mount(rootComponent, this.container);
  }

  /** Starts the application at `options.url` and waits for the first navigation and its data. */
  static async start<T extends object>(rootModule: Type, rootComponent: Type<T>, options: AppTesterOptions = {}): Promise<AppTester<T>> {
    const tester = new AppTester(rootModule, rootComponent, options);
    await tester.settle();
    return tester;
  }

  /** The root Component instance. */
  get root(): T {
    return this.ref.instance;
  }

  /** The current app path, e.g. `/books/42`. */
  get url(): string {
    return this.app.navigation.url;
  }

  /** Navigates as the router would, then waits until the new page has settled. */
  async navigate(url: string): Promise<boolean> {
    const navigated = await this.app.navigation.navigate(url);
    await this.settle();
    return navigated;
  }
}
