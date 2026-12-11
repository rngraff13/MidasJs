import { Component, Module, Service, type OnInit } from "@midasjs/core";

let nextId = 0;

@Service()
export class Counter {
  readonly id = ++nextId;
}

@Service()
export class Unregistered {}

@Service()
export class NeedsCounter {
  constructor(readonly counter: Counter) {}
}

@Component({ selector: "scoped-child", view: "./child.html" })
export class ChildComponent {
  constructor(readonly counter: Counter) {}
}

@Component({ selector: "scoped-parent", view: "./parent.html", services: [Counter] })
export class ParentComponent {
  constructor(readonly counter: Counter) {}
}

@Component({ selector: "needs-unregistered" })
export class NeedsUnregisteredComponent {
  constructor(readonly service: Unregistered) {}
}

@Component({ selector: "async-init", view: "./async-init.html" })
export class AsyncInitComponent implements OnInit {
  status = "loading";

  async onInit(): Promise<void> {
    await Promise.resolve();
    this.status = "ready";
  }
}

@Component({ selector: "unknown-child", view: "./unknown-child.html" })
export class UnknownChildComponent {}

@Component({ selector: "not-declared" })
export class NotDeclaredComponent {}

@Module({
  components: [ChildComponent, ParentComponent, NeedsUnregisteredComponent, AsyncInitComponent, UnknownChildComponent],
})
export class ScopesModule {}
