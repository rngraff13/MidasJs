import { Component, Field, Form, Module, Validators } from "@midasjs/core";

export type Plan = "free" | "pro";

@Component({ selector: "good-form", view: "./good.html", styles: "./good.css" })
export class GoodFormComponent {
  readonly plans: Plan[] = ["free", "pro"];
  readonly form = new Form({
    name: new Field("", [Validators.required(), Validators.maxLength(40)]),
    age: new Field<number | null>(null, [Validators.min(13)]),
    agree: new Field(false, [Validators.required()]),
    plan: new Field<Plan>("free"),
    size: new Field("m"),
    tags: new Field<string[]>([]),
  });
}

@Component({ selector: "bad-form", view: "./bad.html" })
export class BadFormComponent {
  readonly name = "not a field";
  readonly form = new Form({
    count: new Field(0),
    agree: new Field(""),
    plan: new Field<Plan>("free"),
  });
}

@Component({ selector: "missing-styles", view: "./good.html", styles: "./missing.css" })
export class MissingStylesComponent extends GoodFormComponent {}

@Component({ selector: "styles-no-view", styles: "./good.css" })
export class StylesNoViewComponent {}

@Module({ components: [GoodFormComponent, BadFormComponent, MissingStylesComponent, StylesNoViewComponent] })
export class FormsModule {}
