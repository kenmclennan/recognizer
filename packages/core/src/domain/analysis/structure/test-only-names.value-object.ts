import {
  LIBRARY_API_HINT,
  SUMMARY_TEST_FILES,
} from "./test-importers.value-object.js";

export interface TestOnlyName {
  readonly name: string;
  readonly testFiles: readonly string[];
}

export class TestOnlyNames {
  constructor(private readonly marked: readonly TestOnlyName[]) {}

  clause(): string {
    const words = this.words();

    return `; only tests import ${words.names} (${words.files}), so if nothing outside the repository uses ${words.them}, delete ${words.them} with ${words.their} tests${LIBRARY_API_HINT}`;
  }

  sentence(): string {
    const words = this.words();

    return `Only tests import ${words.names}: if nothing outside the repository uses ${words.them}, delete ${words.them} with ${words.their} tests${LIBRARY_API_HINT}.`;
  }

  private words(): {
    names: string;
    them: string;
    their: string;
    files: string;
  } {
    const { marked } = this;
    const files = [...new Set(marked.flatMap((entry) => entry.testFiles))].sort(
      (a, b) => (a < b ? -1 : a > b ? 1 : 0),
    );
    const shown = files.slice(0, SUMMARY_TEST_FILES).join(", ");
    const more = files.length - SUMMARY_TEST_FILES;

    return {
      names: marked.map((entry) => entry.name).join(", "),
      them: marked.length === 1 ? "it" : "them",
      their: marked.length === 1 ? "its" : "their",
      files: `${shown}${more > 0 ? ` and ${more} more` : ""}`,
    };
  }
}
