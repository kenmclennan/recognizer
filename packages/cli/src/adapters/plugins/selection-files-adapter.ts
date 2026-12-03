import { resolve } from "node:path";
import type { SelectionFileRead, SelectionFiles } from "@recognizer/core";
import type { Io } from "../../cli.js";

export class SelectionFilesAdapter implements SelectionFiles {
  constructor(private readonly io: Io) {}

  readJson(file: string): SelectionFileRead {
    let text: string;

    try {
      text = this.io.readFile(resolve(file));
    } catch (error) {
      return { kind: "unreadable", reason: (error as Error).message };
    }

    try {
      return { kind: "read", value: JSON.parse(text) };
    } catch (error) {
      return { kind: "invalid", reason: (error as Error).message };
    }
  }

  absolute(file: string): string {
    return resolve(file);
  }
}
