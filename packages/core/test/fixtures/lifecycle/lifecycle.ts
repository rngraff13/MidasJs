import { Component, Input, Module, type InputChanges, type OnChanges, type OnInit } from "@midasjs/core";

@Component({ selector: "test-cover", view: "./cover.html" })
export class CoverComponent implements OnInit, OnChanges {
  static last: CoverComponent | null = null;
  @Input() isbn = "";
  @Input() size = "s";
  url = "";
  readonly calls: string[] = [];
  readonly seen: Array<InputChanges<CoverComponent>> = [];

  constructor() {
    CoverComponent.last = this;
  }

  onInit(): void {
    this.calls.push(`init ${this.isbn}`);
    this.url = `/covers/${this.isbn}-${this.size}.jpg`;
  }

  onChanges(changes: InputChanges<this>): void {
    this.calls.push(`changes ${Object.keys(changes).join(",")}`);
    this.seen.push(changes);
    this.url = `/covers/${this.isbn}-${this.size}.jpg`;
  }
}

@Component({ selector: "test-shelf", view: "./shelf.html" })
export class ShelfComponent {
  isbn = "111";
  size = "s";
  title = "Shelf";
}

@Module({ components: [ShelfComponent, CoverComponent] })
export class LifecycleModule {}
