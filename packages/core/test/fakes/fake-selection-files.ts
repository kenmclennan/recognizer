import type { SelectionFileRead, SelectionFiles } from "../../src/index.js";

export class FakeSelectionFiles implements SelectionFiles {
  readonly files = new Map<string, string>();

  readJson(file: string): SelectionFileRead {
    const text = this.files.get(file);

    if (text === undefined) {
      return { kind: "unreadable", reason: "ENOENT" };
    }

    try {
      return { kind: "read", value: JSON.parse(text) };
    } catch (error) {
      return { kind: "invalid", reason: (error as Error).message };
    }
  }

  absolute(file: string): string {
    return `/abs/${file}`;
  }
}
