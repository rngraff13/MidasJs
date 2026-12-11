import { Component, Model, Module, Pipe, Service, type PipeTransform } from "@midasjs/core";

@Service()
export class Counter {
  calls = 0;
}

/** Pure (default): counts its transform calls in a service, so tests can observe caching. */
@Pipe()
export class ShoutPipe implements PipeTransform {
  constructor(private readonly counter: Counter) {}
  transform(value: string, suffix = "!"): string {
    this.counter.calls++;
    return `${value.toUpperCase()}${suffix}`;
  }
}

@Pipe({ name: "stamp", pure: false })
export class StampPipe implements PipeTransform {
  private runs = 0;
  transform(value: string): string {
    return `${value}#${++this.runs}`;
  }
}

@Pipe({ name: "date" })
export class ClashingPipe implements PipeTransform {
  transform(value: unknown): unknown {
    return value;
  }
}

@Module({ pipes: [ShoutPipe], exports: [ShoutPipe] })
export class TextModule {}

@Model()
export class Greeting {
  constructor(
    readonly text: string,
    readonly when: string,
  ) {}
  get long(): boolean {
    return this.text.length > 10;
  }
}

@Component({ selector: "pipe-host", view: "./pipe-host.html" })
export class PipeHost {
  greeting = new Greeting("hello", "2026-11-08");
  name = "ada";
  tick = 0;
  items = ["a", "b"];
}

@Component({ selector: "unknown-pipe-host", view: "./unknown-pipe-host.html" })
export class UnknownPipeHost {
  name = "x";
}

@Module({
  components: [PipeHost, UnknownPipeHost],
  pipes: [StampPipe],
  services: [Counter],
  imports: [TextModule],
  partials: ["./label.partial.html"],
})
export class PipesModule {}

@Module({ pipes: [ClashingPipe] })
export class ClashingModule {}
