import { Pipe, type PipeTransform } from "@midasjs/core";

/** `{{ text | excerpt(60) }}`: shortens text at a word boundary. Pure: re-runs only when the text or length change. */
@Pipe()
export class ExcerptPipe implements PipeTransform {
  transform(text: string | null | undefined, length = 80): string {
    if (!text || text.length <= length) {
      return text ?? "";
    }
    const cut = text.slice(0, length);
    const space = cut.lastIndexOf(" ");
    return `${(space > length / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
  }
}
