import { Component, Module, Router } from "@midasjs/core";

@Component({ selector: "eager-page", view: "./page.html" })
export class EagerPageComponent {}

@Router({ routes: [{ path: "", component: EagerPageComponent }] })
export class EagerLazyRouter {}

@Module({ components: [EagerPageComponent], router: EagerLazyRouter })
export class EagerLazyModule {}
