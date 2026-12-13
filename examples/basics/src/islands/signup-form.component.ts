import { Component, Field, Form, Input, Validators } from "@midasjs/core";

@Component({ selector: "signup-form", view: "./signup-form.component.html", styles: "./signup-form.component.css" })
export class SignupFormComponent {
  @Input() plan = "starter";
  readonly form = new Form({
    email: new Field("", [Validators.required("Enter your email address."), Validators.email()]),
  });
  submitted = false;

  submit(): void {
    this.submitted = this.form.validate();
  }
}
