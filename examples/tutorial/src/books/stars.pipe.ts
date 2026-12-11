import { Pipe, type PipeTransform } from "@midasjs/core";

/** `{{ book.rating | stars }}` -> "★★★★☆". Empty for unrated books. */
@Pipe()
export class StarsPipe implements PipeTransform {
  transform(rating: number | null, max = 5): string {
    return rating === null ? "" : "★".repeat(rating) + "☆".repeat(Math.max(0, max - rating));
  }
}
