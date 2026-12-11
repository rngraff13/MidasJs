import { Service } from "@midasjs/core";

@Service()
export class LogService {
  readonly entries: string[] = [];

  write(entry: string): void {
    this.entries.push(entry);
  }
}
