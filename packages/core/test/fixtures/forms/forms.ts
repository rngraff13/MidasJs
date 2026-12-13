import { Component, Field, Form, Module, Validators } from "@midasjs/core";

export interface Plan {
  readonly id: number;
  readonly name: string;
}

export const PLANS: readonly Plan[] = [
  { id: 1, name: "Free" },
  { id: 2, name: "Pro" },
];

@Component({ selector: "test-signup", view: "./signup.html" })
export class SignupComponent {
  readonly plans = PLANS;
  readonly form = new Form(
    {
      name: new Field("", [Validators.required("Enter your name."), Validators.maxLength(10)]),
      age: new Field<number | null>(null, [Validators.min(13)]),
      agree: new Field(false, [Validators.required("Accept the terms.")]),
      plan: new Field<Plan | null>(null, [Validators.required("Choose a plan.")]),
      size: new Field("m"),
      email: new Field("", [Validators.email()]),
    },
    [(value) => (value.name === "admin" && value.plan?.id === 1 ? "Admins need a paid plan." : null)],
  );
  submitted: unknown = null;

  submit(): void {
    if (this.form.validate()) {
      this.submitted = this.form.value;
    }
  }
}

@Module({ components: [SignupComponent] })
export class FormsModule {}
