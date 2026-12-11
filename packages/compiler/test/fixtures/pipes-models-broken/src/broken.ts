import { Component, Model, Module, Pipe } from "@midasjs/core";

@Pipe()
export class NoTransformPipe {}

@Pipe({ name: "json" })
export class MyJsonPipe {
  transform(value: unknown): string {
    return String(value);
  }
}

@Pipe()
export class OrphanPipe {
  transform(value: number): number {
    return value;
  }
}

@Pipe()
export class TwicePipe {
  transform(value: number, factor: number): number {
    return value * factor;
  }
}

@Model()
export class Account {
  balance = 0;
  deposit(amount: number): void {
    this.balance += amount;
  }
  set total(value: number) {
    this.balance = value;
  }
}

@Component({ selector: "broken-view", view: "./broken-view.html" })
export class BrokenView {
  count = 2;
  label = "x";
}

@Module({ components: [BrokenView], pipes: [NoTransformPipe, MyJsonPipe, TwicePipe] })
export class BrokenModule {}
