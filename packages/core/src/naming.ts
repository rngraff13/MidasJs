/**
 * The template name derived for a `@Pipe` without an explicit one:
 * `CurrencyPipe` -> `currency`, `TimeAgoPipe` -> `timeAgo`, `URLEncodePipe` -> `urlEncode`.
 * Shared by the runtime and `@midasjs/compiler`, so both agree.
 */
export function pipeName(className: string): string {
  const base = className.replace(/Pipe$/, "") || className;
  return base.replace(/^[A-Z]+(?=[A-Z][a-z])|^[A-Z]+$|^[A-Z]/, (head) => head.toLowerCase());
}

/** Built-in pipe names and the `@midasjs/core` classes implementing them. */
export const BUILT_IN_PIPE_CLASSES: Readonly<Record<string, string>> = {
  date: "DatePipe",
  number: "NumberPipe",
  currency: "CurrencyPipe",
  percent: "PercentPipe",
  upper: "UpperPipe",
  lower: "LowerPipe",
  json: "JsonPipe",
};

/** Pipe names are used as identifiers in templates. */
export const PIPE_NAME_PATTERN = /^[A-Za-z_$][\w$]*$/;

/**
 * The selector derived for a `@Page` without an explicit one:
 * `PricingPage` -> `pricing-page`, `FAQPage` -> `faq-page`, `About` -> `about-page`.
 * Shared by the runtime and `@midasjs/compiler`, so both agree.
 */
export function pageSelector(className: string): string {
  const kebab = className
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase();
  return kebab.includes("-") ? kebab : `${kebab}-page`;
}
