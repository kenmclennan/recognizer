import { describe, expect, it } from "vitest";
import { ScanDocumentsAdapter } from "../../src/adapters/filesystem/scan-documents-adapter.js";
import type { InputError } from "../../src/errors.js";
import { SCAN_SCHEMA_VERSION } from "../../src/scan.js";

describe("ScanDocumentsAdapter (non-gating)", () => {
  it("refuses a version above the current one in validated mode", () => {
    const adapter = new ScanDocumentsAdapter();
    const version = SCAN_SCHEMA_VERSION + 1;

    let messages: string[] = [];

    try {
      adapter.repository(
        [
          {
            language: "python",
            document: { schema_version: version },
          },
        ],
        "validated",
      );
    } catch (error) {
      messages = (error as InputError).messages;
    }

    expect(messages).toEqual([
      `scan has schema_version ${version}, recognizer accepts ${SCAN_SCHEMA_VERSION}`,
    ]);
  });
});
