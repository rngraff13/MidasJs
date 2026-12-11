import { Page } from "@midasjs/core";

/** An SPA page: interactive components, an @Output(), and inherited views. */
@Page({ view: "./playground.page.html" })
export class PlaygroundPage {
  counterStart = 3;
  lastCount: number | null = null;

  onCountChanged(count: number): void {
    this.lastCount = count;
  }
}
