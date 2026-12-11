import { definePipe } from "../metadata.js";

/**
 * The contract of a Pipe. `transform` receives the piped value first, then the
 * arguments: `{{ price | currency("EUR") }}` calls `transform(price, "EUR")`.
 */
export interface PipeTransform {
  /** Formats `value`; template arguments follow it in order. */
  transform(value: unknown, ...args: unknown[]): unknown;
}

/** `"short" | "medium" | "long" | "full"` (a date style) or `Intl.DateTimeFormatOptions`. */
export type DateFormat = "short" | "medium" | "long" | "full" | Intl.DateTimeFormatOptions;

function toDate(value: Date | string | number): Date {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    // A plain calendar date means that day where the page is viewed, not midnight UTC.
    const [year, month, day] = value.split("-").map(Number) as [number, number, number];
    return new Date(year, month - 1, day);
  }
  return value instanceof Date ? value : new Date(value);
}

/** `{{ published | date("long") }}`: formats dates with `Intl.DateTimeFormat`. */
export class DatePipe implements PipeTransform {
  transform(value: Date | string | number | null | undefined, format: DateFormat = "medium", locale?: string): string {
    if (value === null || value === undefined || value === "") {
      return "";
    }
    const date = toDate(value);
    if (Number.isNaN(date.getTime())) {
      return "";
    }
    const options: Intl.DateTimeFormatOptions = typeof format === "string" ? { dateStyle: format } : format;
    return new Intl.DateTimeFormat(locale, options).format(date);
  }
}

/** `{{ total | number({ maximumFractionDigits: 1 }) }}`: formats numbers with `Intl.NumberFormat`. */
export class NumberPipe implements PipeTransform {
  transform(value: number | null | undefined, options?: Intl.NumberFormatOptions, locale?: string): string {
    return value === null || value === undefined || Number.isNaN(value) ? "" : new Intl.NumberFormat(locale, options).format(value);
  }
}

/** `{{ price | currency("EUR") }}`: formats an amount in a currency (default USD). */
export class CurrencyPipe implements PipeTransform {
  transform(value: number | null | undefined, currency = "USD", options?: Intl.NumberFormatOptions, locale?: string): string {
    return value === null || value === undefined || Number.isNaN(value)
      ? ""
      : new Intl.NumberFormat(locale, { ...options, style: "currency", currency }).format(value);
  }
}

/** `{{ ratio | percent }}`: `0.25` becomes `25%`. */
export class PercentPipe implements PipeTransform {
  transform(value: number | null | undefined, options?: Intl.NumberFormatOptions, locale?: string): string {
    return value === null || value === undefined || Number.isNaN(value)
      ? ""
      : new Intl.NumberFormat(locale, { ...options, style: "percent" }).format(value);
  }
}

/** `{{ name | upper }}` */
export class UpperPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return value === null || value === undefined ? "" : String(value).toUpperCase();
  }
}

/** `{{ name | lower }}` */
export class LowerPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return value === null || value === undefined ? "" : String(value).toLowerCase();
  }
}

/** `{{ state | json }}`: for debugging. Impure, so it reflects mutations. */
export class JsonPipe implements PipeTransform {
  transform(value: unknown, indent = 2): string {
    return JSON.stringify(value, null, indent) ?? "";
  }
}

definePipe(DatePipe, { name: "date" });
definePipe(NumberPipe, { name: "number" });
definePipe(CurrencyPipe, { name: "currency" });
definePipe(PercentPipe, { name: "percent" });
definePipe(UpperPipe, { name: "upper" });
definePipe(LowerPipe, { name: "lower" });
definePipe(JsonPipe, { name: "json", pure: false });

/**
 * Pipes available in every view without registration. Their names are
 * reserved: an application Pipe may not reuse them.
 */
export const BUILT_IN_PIPES: ReadonlyMap<string, new () => PipeTransform> = new Map<string, new () => PipeTransform>([
  ["date", DatePipe],
  ["number", NumberPipe],
  ["currency", CurrencyPipe],
  ["percent", PercentPipe],
  ["upper", UpperPipe],
  ["lower", LowerPipe],
  ["json", JsonPipe],
]);
