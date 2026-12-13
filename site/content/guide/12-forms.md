---
title: Forms
summary: Field and Form classes with validators, the [field] binding, showing errors, and submitting.
---

A form's state lives in the Component, in `Field` and `Form` objects from `@midasjs/core`. A `[field]` binding connects each control to its Field. There are no value streams or subscriptions: fields are ordinary objects that change detection reads like any other state.

```ts
import { Component, Field, Form, Validators } from "@midasjs/core";
import type { Plan } from "./plan.js";

@Component({ selector: "signup-form", view: "./signup-form.component.html" })
export class SignupFormComponent {
  readonly plans: readonly Plan[] = [
    { id: "free", name: "Free" },
    { id: "pro", name: "Pro" },
  ];
  readonly form = new Form({
    email: new Field("", [Validators.required("Enter your email address."), Validators.email()]),
    age: new Field<number | null>(null, [Validators.min(13, "You must be 13 or older.")]),
    plan: new Field<Plan | null>(null, [Validators.required("Choose a plan.")]),
    terms: new Field(false, [Validators.required("Accept the terms to continue.")]),
  });

  submit(): void {
    if (this.form.validate()) {
      console.log(this.form.value); // { email: string, age: number | null, plan: Plan | null, terms: boolean }
    }
  }
}
```

```html
<form novalidate (submit)="$event.preventDefault(); submit()">
  <label>Email <input type="email" [field]="form.fields.email"></label>
  <small class="error" *if="form.fields.email.visibleError">{{ form.fields.email.visibleError }}</small>

  <label>Age <input type="number" [field]="form.fields.age"></label>
  <small class="error" *if="form.fields.age.visibleError">{{ form.fields.age.visibleError }}</small>

  <select [field]="form.fields.plan">
    <option [value]="null">Choose a plan</option>
    <option *for="let plan of plans" [value]="plan">{{ plan.name }}</option>
  </select>

  <label><input type="checkbox" [field]="form.fields.terms"> I accept the terms</label>

  <button type="submit">Sign up</button>
</form>
```

`novalidate` turns off the browser's own validation messages, so the form's validators decide.

## Fields

`new Field(initial, validators)` holds one value. Its type comes from the initial value, or from a type argument when the initial value does not say enough (`new Field<number | null>(null)`).

| Member | Meaning |
| --- | --- |
| `value` | The current value; assign to it to change the control. |
| `initial`, `dirty` | The starting value, and whether `value` differs from it. |
| `touched` | Set when the user leaves the control, by `markTouched()`, or by `Form.validate()`. |
| `errors`, `error` | Every validator message for the current value, and the first one (`null` when valid). |
| `visibleError` | `error` once the field is touched, otherwise `null`: the message to show. |
| `valid`, `invalid` | Whether there are no errors. |
| `disabled` | Disables the control and skips validation. |
| `reset(value?)` | Sets the value and `initial`, and clears `touched`. |

## The `[field]` binding

`[field]` works on `<input>`, `<textarea>`, and `<select>`. It shows the field's value, writes the user's input back, marks the field touched on blur, sets `disabled`, and sets `aria-invalid="true"` while a touched field is invalid (useful for styling). The value is converted for the control, and the compiler checks the Field's type against it:

| Control | Field type |
| --- | --- |
| `<input>` (text, email, date, and others), `<textarea>` | `Field<string>` |
| `<input type="number">`, `<input type="range">` | `Field<number \| null>` (empty is `null`) |
| `<input type="checkbox">` | `Field<boolean>` |
| `<input type="radio" value="...">`, one `[field]` per radio | the radio values' type |
| `<select>` | the options' `[value]` type (or `string`) |
| `<select multiple>` | an array of the options' type |

Options and radios can carry any value with `[value]`, such as objects or `null`; the field receives that value, not a string. Binding `Field<number>` to a number input is a type error, because an empty input produces `null`.

On a Component element, `[field]` is an ordinary input, so a custom control can declare `@Input() field!: Field<string>` and use the Field the same way.

## Validators

`Validators.required()`, `minLength(n)`, `maxLength(n)`, `pattern(regex)`, `email()`, `min(n)`, and `max(n)` each take an optional message. Only `required` rejects empty values (`null`, blank strings, `false`, and empty arrays); the others accept them, so combine them with `required` when a value is needed.

A validator is a function from the value to an error message or `null`, so custom rules are plain functions:

```ts
const noSpaces = (value: string) => (value.includes(" ") ? "Use no spaces." : null);
const username = new Field("", [Validators.required(), noSpaces]);
```

## Forms

`new Form(fields, validators?)` groups fields. `form.fields` keeps their types, and `form.value` is the typed value object.

| Member | Meaning |
| --- | --- |
| `validate()` | Marks every field touched (so their errors show) and returns whether the form is valid. |
| `valid`, `invalid`, `dirty`, `touched` | Across all fields. |
| `errors`, `error` | Messages from the form's own validators. |
| `reset(values?)` | Resets every field, to the given values where present. |
| `patch(values)` | Sets some fields' values without changing `initial` or `touched`, for example after loading a record. |

Form validators check across fields; they receive the whole value:

```ts
readonly form = new Form(
  { password: new Field(""), confirm: new Field("") },
  [(value) => (value.password === value.confirm ? null : "The passwords do not match.")],
);
```

Show `form.error` near the submit button.

## Testing forms

The [testers](/guide/testing) type, check, and select like a user:

```ts
tester.type("input[type=email]", "ada@example.com");
tester.check("input[type=checkbox]");
tester.select("select", "Pro");
tester.click("button[type=submit]");
```
