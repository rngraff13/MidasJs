import { Model } from "@midasjs/core";

/** A pricing plan. Models are data only: fields, a constructor, and getters. */
@Model()
export class Plan {
  constructor(
    readonly id: string,
    readonly name: string,
    /** Monthly price in USD, or `null` for a free plan. */
    readonly monthly: number | null,
    readonly features: readonly string[],
  ) {}

  get free(): boolean {
    return this.monthly === null;
  }
}
