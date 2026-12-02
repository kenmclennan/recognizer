import type { BaselineEntry, BaselineRepository } from "@recognizer/core";
import { RepositoryRoot } from "@recognizer/core";
import { parseBaseline, serialiseBaseline } from "../../baseline-document.js";
import type { Io } from "../../cli.js";
import { InputError } from "../../errors.js";
import { readRepositoryText } from "./repository-text.js";

export { parseBaseline, serialiseBaseline };

export const BASELINE_RELATIVE = `${RepositoryRoot.FOLDER}/baselines/violations.json`;

export function baselineFile(root: string): string {
  return `${root.replace(/\/+$/, "")}/${BASELINE_RELATIVE}`;
}

export class BaselineUnreadable extends InputError {
  readonly reason: string;

  constructor(path: string, reason: string) {
    super([`cannot read baseline file: ${path}`]);
    this.name = "BaselineUnreadable";
    this.reason = reason;
  }
}

export class BaselineAdapter implements BaselineRepository {
  constructor(private readonly io: Io) {}

  exists(path: string): boolean {
    return this.io.exists(path);
  }

  read(path: string): BaselineEntry[] {
    let text: string;

    try {
      text = this.io.readFile(path);
    } catch (error) {
      throw new BaselineUnreadable(path, (error as Error).message);
    }

    return parseBaseline(text);
  }

  write(path: string, entries: BaselineEntry[]): void {
    this.io.writeFile(path, serialiseBaseline(entries));
  }

  hash(root: string): string {
    return readRepositoryText(this.io, baselineFile(root)).hash;
  }
}
