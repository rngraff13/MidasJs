// The parts of jsdom the static renderer uses. jsdom ships no typings, and
// `@types/jsdom` is not a dependency, so these are declared locally.

export interface JsdomOptions {
  readonly url?: string;
  readonly pretendToBeVisual?: boolean;
}

export interface JsdomInstance {
  readonly window: Window & typeof globalThis;
  serialize(): string;
}

export interface JsdomModule {
  readonly JSDOM: new (html?: string, options?: JsdomOptions) => JsdomInstance;
}

/** Loads jsdom (a non-literal specifier, so TypeScript does not look for its typings). */
export async function loadJsdom(): Promise<JsdomModule> {
  const specifier: string = "jsdom";
  try {
    return (await import(specifier)) as JsdomModule;
  } catch {
    throw new Error("midas: static rendering needs jsdom. Install it in this project: npm install --save-dev jsdom");
  }
}
