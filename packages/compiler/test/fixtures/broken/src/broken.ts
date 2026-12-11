import { Component, EventEmitter, Input, Module, Output, Service } from "@midasjs/core";

export interface Clock {
  now(): number;
}

@Service()
export class OrphanService {}

@Component({ selector: "child-item", view: "./child.html" })
export class ChildComponent {
  @Input() count = 0;
  @Output() picked = new EventEmitter<string>();
}

@Component({ selector: "broken-page", view: "./page.html" })
export class PageComponent {
  label = "hello";
  private secret = 1;

  constructor(readonly orphan: OrphanService) {}

  pick(value: number): void {
    void value;
  }
}

@Component({ selector: "lonely-thing" })
export class LonelyComponent {
  constructor(readonly clock: Clock) {}
}

@Module({ components: [ChildComponent, PageComponent] })
export class BrokenModule {}
