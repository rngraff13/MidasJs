import { Component, Guard, Input, Module, Router, Service } from "@midasjs/core";
import { EagerLazyModule } from "./eager-lazy.module.js";

@Service()
export class SessionService {}

@Guard()
export class LazyGuard {}

@Component({ selector: "item-page", view: "./page.html" })
export class ItemComponent {}

@Component({ selector: "order-page", view: "./page.html" })
export class OrderComponent {
  @Input() id = 0;
}

@Component({ selector: "other-page", view: "./page.html" })
export class OtherComponent {}

@Component({ selector: "feature-page", view: "./page.html" })
export class FeatureComponent {}

@Router({ routes: [{ path: "feature", component: FeatureComponent }] })
export class FeatureRouter {}

@Module({ components: [FeatureComponent], router: FeatureRouter })
export class FeatureModule {}

@Module({ components: [OtherComponent] })
export class OtherModule {}

@Router({
  routes: [
    { path: "items/:slug", component: ItemComponent },
    { path: "orders/:id", component: OrderComponent, guards: [SessionService, LazyGuard] },
    { path: "other", component: OtherComponent },
    { path: "missing", load: () => import("./nope.module.js") },
    { path: "no-router", load: () => import("./no-router.module.js") },
    { path: "eager", load: () => import("./eager-lazy.module.js") },
    { path: "old", component: ItemComponent, redirectTo: "/" },
    { path: "**", component: ItemComponent },
    { path: "orders/:id", component: OrderComponent },
  ],
})
export class BrokenRouter {}

@Module({
  components: [ItemComponent, OrderComponent],
  imports: [FeatureModule, EagerLazyModule],
  router: BrokenRouter,
})
export class BrokenModule {}
