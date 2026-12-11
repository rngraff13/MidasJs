import { Component, Input, Module, Pipe, Service, type PipeTransform } from "@midasjs/core";
import type { Customer } from "./models.js";

@Service()
export class Formatter {
  readonly prefix = "#";
}

@Pipe()
export class InitialsPipe implements PipeTransform {
  constructor(private readonly formatter: Formatter) {}
  transform(name: string, max = 2): string {
    return this.formatter.prefix + name.split(" ").map((part) => part[0]).slice(0, max).join("");
  }
}

@Pipe({ name: "ago", pure: false })
export class RelativeTimePipe implements PipeTransform {
  transform(value: Date): string {
    return String(Date.now() - value.getTime());
  }
}

@Module({ pipes: [InitialsPipe], services: [Formatter], exports: [InitialsPipe] })
export class TextModule {}

@Component({ selector: "customer-card", view: "./customer-card.html" })
export class CustomerCard {
  @Input() customer!: Customer;
  seen = new Date();
}

@Module({ components: [CustomerCard], pipes: [RelativeTimePipe], imports: [TextModule], partials: ["./badge.partial.html"] })
export class AppModule {}
