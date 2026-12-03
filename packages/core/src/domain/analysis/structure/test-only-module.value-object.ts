import type { TestImporter } from "../finding.entity.js";
import {
  LIBRARY_API_HINT,
  SUMMARY_TEST_FILES,
} from "./test-importers.value-object.js";

export class TestOnlyModule {
  constructor(
    private readonly id: string,
    private readonly importers: readonly TestImporter[],
  ) {}

  summary(): string {
    const { id, importers } = this;
    const shown = importers
      .slice(0, SUMMARY_TEST_FILES)
      .map((importer) => importer.file)
      .join(", ");
    const more = importers.length - SUMMARY_TEST_FILES;
    const count = `${importers.length} test ${importers.length === 1 ? "file" : "files"}`;

    return `${id} is imported only by ${count}: ${shown}${more > 0 ? ` and ${more} more` : ""}; it is not an entry point, so if it only supports tests move it next to them rather than deleting it${LIBRARY_API_HINT}`;
  }
}
