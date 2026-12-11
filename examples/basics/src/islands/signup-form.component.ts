import { Component, Input } from "@midasjs/core";

@Component({ selector: "signup-form", view: "./signup-form.component.html" })
export class SignupFormComponent {
  @Input() plan = "starter";
  email = "";
  submitted = false;

  get valid(): boolean {
    return /^[^@\s]+@[^@\s]+$/.test(this.email);
  }

  submit(): void {
    this.submitted = this.valid;
  }
}
