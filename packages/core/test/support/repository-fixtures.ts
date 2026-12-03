import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export class RepositoryFixtures {
  private readonly root: string;

  constructor(from: string = import.meta.dirname) {
    let directory = from;

    while (!readdirSync(directory).includes("fixtures")) {
      directory = dirname(directory);
    }

    this.root = directory;
  }

  read(path: string): string {
    return readFileSync(join(this.root, path), "utf8");
  }
}
