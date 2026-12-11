import { Model } from "@midasjs/core";

/** @model */
export interface Address {
  street: string;
  city: string;
}

/** @model */
export type Tag = { label: string; color?: string };

@Model()
export class Customer {
  constructor(
    readonly name: string,
    readonly address: Address,
  ) {}
  tags: Tag[] = [];
  get display(): string {
    return this.name;
  }
}
