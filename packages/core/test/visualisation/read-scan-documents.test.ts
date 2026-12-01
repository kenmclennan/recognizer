import { describe, expect, it } from "vitest";
import type { ScanDocuments } from "../../src/application/visualisation/ports/scan-documents.js";
import {
  readScanFile,
  readStructure,
} from "../../src/application/visualisation/read-scan-documents.js";
import { Repository } from "../../src/domain/repository.js";

function portOf(texts: Record<string, string> = {}) {
  const modes: string[] = [];
  const port: ScanDocuments = {
    schemaVersion: 7,
    breakingVersions: [7],
    text(path) {
      const text = texts[path];

      if (text === undefined) {
        throw new Error(`no such file ${path}`);
      }

      return text;
    },
    repository(_inputs, mode) {
      modes.push(mode);

      return Repository.join([]);
    },
  };

  return { port, modes };
}

const scan = (version: number) =>
  JSON.stringify({
    schema_version: version,
    modules: [],
    edges: [],
    foreign: [],
  });

describe("readStructure", () => {
  it("names exactly the two refused files among three, in input order", () => {
    const { port } = portOf();
    const read = readStructure(port, [
      { file: "scan.go.json", text: scan(9) },
      { file: "scan.python.json", text: scan(7) },
      { file: "scan.kotlin.json", text: scan(6) },
    ]);

    expect(read.scans.map((one) => one.file)).toEqual(["scan.python.json"]);
    expect(read.notices).toEqual([
      "scan.go.json has schema_version 9; this viewer reads 7",
      "scan.kotlin.json has schema_version 6; this viewer reads 7",
    ]);
  });
});

describe("readScanFile", () => {
  it("reports the read stage when the port cannot read the file", () => {
    const { port } = portOf();
    const read = readScanFile(port, "missing.json", { validate: true });

    expect(read).toEqual({
      ok: false,
      stage: "read",
      detail: "no such file missing.json",
    });
  });

  it("reports the parse stage for text that is not JSON", () => {
    const { port } = portOf({ "bad.json": "{" });
    const read = readScanFile(port, "bad.json", { validate: false });

    expect(read.ok).toBe(false);
    expect(read.ok === false && read.stage).toBe("parse");
  });

  it("selects the port mode from validate", () => {
    const { port, modes } = portOf({ "a.json": scan(7) });

    expect(readScanFile(port, "a.json", { validate: true }).ok).toBe(true);
    expect(modes).toHaveLength(1);
    expect(modes[0]).toBe("validated");

    expect(readScanFile(port, "a.json", { validate: false }).ok).toBe(true);
    expect(modes).toHaveLength(2);
    expect(modes[1]).toBe("unchecked");
  });
});
