/**
 * Forms: plain classes that hold a form's state inside a Component.
 *
 * ```ts
 * readonly form = new Form({
 *   name: new Field("", [Validators.required(), Validators.maxLength(40)]),
 *   age: new Field<number | null>(null, [Validators.min(13)]),
 * });
 * ```
 *
 * ```html
 * <input [field]="form.fields.name">
 * <small *if="form.fields.name.visibleError">{{ form.fields.name.visibleError }}</small>
 * ```
 *
 * State is ordinary properties, read by normal change detection; there are no
 * subscriptions or value streams.
 */

/** Checks a value; returns an error message, or `null` when the value is valid. */
export type Validator<T> = (value: T) => string | null;

/** The value type of a Field. */
export type FieldValue<F> = F extends Field<infer T> ? T : never;

/** The value object of a Form: one property per field. */
export type FormValue<F extends FormFields> = { [K in keyof F]: FieldValue<F[K]> };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type FormFields = Record<string, Field<any>>;

/** One form control's value and state. Bind it with `[field]` on `<input>`, `<textarea>`, or `<select>`. */
export class Field<T> {
  private current: T;
  private initialValue: T;
  /** `true` once the user has left the control, or after `markTouched()` / `Form.validate()`. */
  touched = false;
  /** Disabled fields are skipped by validation and set `disabled` on their element. */
  disabled = false;

  constructor(
    initial: T,
    /** Checked in order; each returns an error message or `null`. */
    readonly validators: readonly Validator<NoInfer<T>>[] = [],
  ) {
    this.current = initial;
    this.initialValue = initial;
  }

  /** The current value. Assigning it updates the bound control on the next check. */
  get value(): T {
    return this.current;
  }

  set value(value: T) {
    this.current = value;
  }

  /** The value the field started with, or was last reset to. */
  get initial(): T {
    return this.initialValue;
  }

  /** `true` when the value differs from `initial`. */
  get dirty(): boolean {
    return !Object.is(this.current, this.initialValue);
  }

  /** Every validator's error message for the current value. Empty when valid or disabled. */
  get errors(): readonly string[] {
    if (this.disabled) {
      return [];
    }
    const errors: string[] = [];
    for (const validator of this.validators) {
      const error = validator(this.current);
      if (error !== null) {
        errors.push(error);
      }
    }
    return errors;
  }

  /** The first error message, or `null` when valid. */
  get error(): string | null {
    return this.errors[0] ?? null;
  }

  /** The error to show the user: `error` once the field is touched, otherwise `null`. */
  get visibleError(): string | null {
    return this.touched ? this.error : null;
  }

  /** `true` when there are no errors. */
  get valid(): boolean {
    return this.error === null;
  }

  /** `true` when there are errors. */
  get invalid(): boolean {
    return !this.valid;
  }

  /** Marks the field touched, so `visibleError` shows its error. The `[field]` binding calls this on blur. */
  markTouched(): void {
    this.touched = true;
  }

  /** Sets the value and `initial` (default: the current `initial`) and clears `touched`. */
  reset(value: T = this.initialValue): void {
    this.current = value;
    this.initialValue = value;
    this.touched = false;
  }
}

/** A group of Fields with a typed value. */
export class Form<F extends FormFields> {
  constructor(
    /** The Fields, by name, with their types: `form.fields.email`. */
    readonly fields: F,
    /** Checks across fields (for example, two passwords match). */
    readonly validators: readonly Validator<FormValue<F>>[] = [],
  ) {}

  /** The current value of every field. */
  get value(): FormValue<F> {
    const value: Record<string, unknown> = {};
    for (const [name, field] of this.entries()) {
      value[name] = field.value;
    }
    return value as FormValue<F>;
  }

  /** Form-level error messages (from the Form's own validators). */
  get errors(): readonly string[] {
    const value = this.value;
    return this.validators.map((validator) => validator(value)).filter((error): error is string => error !== null);
  }

  /** The first form-level error, or `null`. */
  get error(): string | null {
    return this.errors[0] ?? null;
  }

  /** `true` when every field and every form-level validator passes. */
  get valid(): boolean {
    return this.entries().every(([, field]) => field.valid) && this.error === null;
  }

  /** `true` when any field or form-level validator fails. */
  get invalid(): boolean {
    return !this.valid;
  }

  /** `true` when any field's value differs from its `initial`. */
  get dirty(): boolean {
    return this.entries().some(([, field]) => field.dirty);
  }

  /** `true` when any field is touched. */
  get touched(): boolean {
    return this.entries().some(([, field]) => field.touched);
  }

  /** Marks every field touched (so errors show) and returns whether the form is valid. */
  validate(): boolean {
    for (const [, field] of this.entries()) {
      field.markTouched();
    }
    return this.valid;
  }

  /** Resets every field, to `values` where given, otherwise to its `initial`. */
  reset(values: Partial<FormValue<F>> = {}): void {
    for (const [name, field] of this.entries()) {
      field.reset(name in values ? (values as Record<string, unknown>)[name] : field.initial);
    }
  }

  /** Sets the given field values without changing `initial` or `touched`. */
  patch(values: Partial<FormValue<F>>): void {
    for (const [name, value] of Object.entries(values)) {
      const field = this.fields[name];
      if (field) {
        field.value = value;
      }
    }
  }

  private entries(): Array<[string, Field<unknown>]> {
    return Object.entries(this.fields);
  }
}

function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === false || (typeof value === "string" && value.trim() === "") || (Array.isArray(value) && value.length === 0);
}

/**
 * Built-in validators. Each takes an optional message. Apart from `required`,
 * they accept empty values, so combine them with `required` when a value is needed.
 */
export class Validators {
  /** Fails for `null`, `undefined`, blank strings, `false` (an unchecked box), and empty arrays. */
  static required(message = "This field is required."): Validator<unknown> {
    return (value) => (isEmpty(value) ? message : null);
  }

  static minLength(length: number, message = `Enter at least ${length} characters.`): Validator<string | null | undefined> {
    return (value) => (!value || value.length >= length ? null : message);
  }

  static maxLength(length: number, message = `Enter at most ${length} characters.`): Validator<string | null | undefined> {
    return (value) => (!value || value.length <= length ? null : message);
  }

  /** The whole value must match `pattern`. */
  static pattern(pattern: RegExp, message = "Enter a value in the expected format."): Validator<string | null | undefined> {
    const whole = new RegExp(`^(?:${pattern.source})$`, pattern.flags.replace(/[gy]/g, ""));
    return (value) => (!value || whole.test(value) ? null : message);
  }

  static email(message = "Enter a valid email address."): Validator<string | null | undefined> {
    return Validators.pattern(/[^\s@]+@[^\s@]+\.[^\s@]+/, message);
  }

  static min(minimum: number, message = `Enter ${minimum} or more.`): Validator<number | null | undefined> {
    return (value) => (value === null || value === undefined || Number.isNaN(value) || value >= minimum ? null : message);
  }

  static max(maximum: number, message = `Enter ${maximum} or less.`): Validator<number | null | undefined> {
    return (value) => (value === null || value === undefined || Number.isNaN(value) || value <= maximum ? null : message);
  }
}
