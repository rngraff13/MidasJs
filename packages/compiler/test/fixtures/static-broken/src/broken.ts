import { Component, Guard, Input, Module, Page, Router, type CanActivate } from "@midasjs/core";

@Guard()
export class AuthGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}

@Component({ selector: "x-button", view: "./button.html" })
export class XButton {
  @Input() label = "";
}

@Page({ view: "./page.html" })
export class ItemPage {
  @Input() id = "";
}

@Page({ view: "./page.html" })
export class SecretPage {}

@Page({ view: "./page.html" })
export class OrphanPage {}

@Page({ view: "./placer.html" })
export class PlacerPage {}

@Router({
  routes: [
    { path: "items/:id", component: ItemPage, render: "static" },
    { path: "secret", guards: [AuthGuard], component: SecretPage, render: "static" },
    { path: "placer", component: PlacerPage, render: "dynamic" },
  ],
})
export class BrokenRouter {}

@Module({ components: [XButton, ItemPage, SecretPage, OrphanPage, PlacerPage], router: BrokenRouter })
export class BrokenModule {}
