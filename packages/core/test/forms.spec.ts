// @vitest-environment jsdom
import { Field, Form, Validators } from "@midasjs/core";
import { ComponentTester } from "@midasjs/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { FormsModule, PLANS, SignupComponent } from "./fixtures/forms/forms.js";

describe("Field, Form, and Validators", () => {
  it("validate values, tracking dirty and touched", () => {
    const name = new Field("", [Validators.required(), Validators.minLength(2)]);
    expect(name.errors).toEqual(["This field is required."]);
    expect(name.visibleError).toBeNull();
    name.value = "a";
    expect(name.error).toBe("Enter at least 2 characters.");
    expect(name.dirty).toBe(true);
    name.markTouched();
    expect(name.visibleError).toBe("Enter at least 2 characters.");
    name.reset();
    expect([name.value, name.dirty, name.touched]).toEqual(["", false, false]);
    name.disabled = true;
    expect(name.valid).toBe(true);
  });

  it("built-in validators accept empty values except required", () => {
    expect(Validators.email()("")).toBeNull();
    expect(Validators.email()("a@b")).not.toBeNull();
    expect(Validators.email()("a@b.co")).toBeNull();
    expect(Validators.pattern(/\d+/)("12a")).not.toBeNull();
    expect(Validators.max(5)(null)).toBeNull();
    expect(Validators.max(5)(6)).toBe("Enter 5 or less.");
    expect(Validators.required()(false)).not.toBeNull();
    expect(Validators.required()([])).not.toBeNull();
    expect(Validators.required()(0)).toBeNull();
  });

  it("groups fields into a typed value with form-level checks", () => {
    const form = new Form({ password: new Field("x"), confirm: new Field("y") }, [(value) => (value.password === value.confirm ? null : "Passwords differ.")]);
    expect(form.value).toEqual({ password: "x", confirm: "y" });
    expect(form.validate()).toBe(false);
    expect(form.fields.confirm.touched).toBe(true);
    form.patch({ confirm: "x" });
    expect(form.valid).toBe(true);
    expect(form.dirty).toBe(true);
    form.reset({ password: "z" });
    expect(form.value).toEqual({ password: "z", confirm: "y" });
    expect(form.dirty).toBe(false);
  });
});

let tester: ComponentTester<SignupComponent> | undefined;
afterEach(() => tester?.destroy());

describe("[field] binding", () => {
  const start = () => (tester = new ComponentTester(SignupComponent, { module: FormsModule }));

  it("writes field values to controls and user input back, converted", () => {
    const t = start();
    const fields = t.instance.form.fields;
    t.type("#name", "Ada");
    t.type("#age", "42");
    t.check("#agree");
    expect(fields.name.value).toBe("Ada");
    expect(fields.age.value).toBe(42);
    expect(fields.agree.value).toBe(true);
    t.type("#age", "");
    expect(fields.age.value).toBeNull();

    const select = t.get<HTMLSelectElement>("#plan");
    expect(select.options.length).toBe(3);
    t.select(select, "Pro");
    expect(fields.plan.value).toBe(PLANS[1]);

    t.check("#size-s");
    expect(fields.size.value).toBe("s");

    fields.name.value = "Grace";
    fields.plan.value = PLANS[0]!;
    fields.size.value = "m";
    t.detectChanges();
    expect(t.get<HTMLInputElement>("#name").value).toBe("Grace");
    expect(select.selectedIndex).toBe(1);
    expect(t.get<HTMLInputElement>("#size-m").checked).toBe(true);
    expect(t.get<HTMLInputElement>("#size-s").checked).toBe(false);
  });

  it("shows errors after blur or validate, with aria-invalid", () => {
    const t = start();
    const name = t.get<HTMLInputElement>("#name");
    expect(t.query("#name-error")).toBeNull();
    t.dispatch(name, "blur");
    expect(t.text("#name-error")).toBe("Enter your name.");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    t.type(name, "Ada");
    expect(t.query("#name-error")).toBeNull();
    expect(name.hasAttribute("aria-invalid")).toBe(false);

    t.click("button");
    expect(t.instance.submitted).toBeNull();
    expect(t.get("#agree").getAttribute("aria-invalid")).toBe("true");
    t.check("#agree");
    const select = t.get<HTMLSelectElement>("#plan");
    t.select(select, "Free");
    t.type(name, "admin");
    t.click("button");
    expect(t.text("#form-error")).toBe("Admins need a paid plan.");
    t.select(select, 2);
    t.click("button");
    expect(t.instance.submitted).toEqual({ name: "admin", age: null, agree: true, plan: PLANS[1], size: "m", email: "" });
  });

  it("reflects disabled and follows a replaced field", () => {
    const t = start();
    const fields = t.instance.form.fields as Record<string, Field<unknown>>;
    fields.name!.disabled = true;
    t.detectChanges();
    expect(t.get<HTMLInputElement>("#name").disabled).toBe(true);
    (t.instance.form.fields as { name: Field<string> }).name = new Field("Replaced");
    t.detectChanges();
    expect(t.get<HTMLInputElement>("#name").value).toBe("Replaced");
    expect(t.get<HTMLInputElement>("#name").disabled).toBe(false);
  });
});
