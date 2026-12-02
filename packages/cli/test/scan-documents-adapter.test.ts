import { Repository, RepositoryWire, ScanLocation } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { ScanDocumentsAdapter } from "../src/adapters/filesystem/scan-documents-adapter.js";

class RecordingDocuments extends ScanDocumentsAdapter {
  readonly modes: string[] = [];
  readonly languages: (string | null)[][] = [];

  override repository(
    inputs: readonly { language: string | null; document: unknown }[],
    mode: "validated" | "unchecked",
  ): Repository {
    this.modes.push(mode);
    this.languages.push(inputs.map((one) => one.language));

    return Repository.join([]);
  }
}

function portOf(texts: Record<string, string> = {}) {
  const port = new RecordingDocuments(
    {
      readFile(path) {
        const text = texts[path];

        if (text === undefined) {
          throw new Error(`no such file ${path}`);
        }

        return text;
      },
    },
    7,
    [7],
  );

  return { port, modes: port.modes };
}

const scan = (version: number) =>
  JSON.stringify({
    schema_version: version,
    modules: [],
    edges: [],
    foreign: [],
  });

describe("ScanDocumentsAdapter language", () => {
  it.each([
    ["scan.python.json", "python"],
    ["scan.typescript.json", "typescript"],
    ["scans/cache/scan.rust.json", "rust"],
    ["scan.json", "unknown"],
    ["notes.json", "unknown"],
  ])("gives %s the language %s", (file, language) => {
    const { port } = portOf();

    expect(port.structure([{ file, text: scan(7) }]).scans[0]?.language).toBe(
      language,
    );
  });
});

describe("ScanDocumentsAdapter.structure", () => {
  it("carries each accepted scan's language and names the refused file", () => {
    const { port } = portOf();
    const read = port.structure([
      { file: "scan.python.json", text: scan(7) },
      { file: "scan.go.json", text: scan(9) },
      { file: "scan.typescript.json", text: scan(7) },
    ]);

    expect(read.scans.map((one) => one.language)).toEqual([
      "python",
      "typescript",
    ]);
    expect(read.notices).toEqual([
      "scan.go.json has schema_version 9; this viewer reads 7",
    ]);
  });

  it("replies each accepted scan with file, language and repository, never the document", () => {
    const { port, modes } = portOf();
    const read = port.structure([
      { file: "scan.python.json", text: scan(7) },
      { file: "scan.go.json", text: scan(9) },
      { file: "scan.typescript.json", text: scan(7) },
    ]);

    expect(modes).toHaveLength(2);
    expect(read.scans.map((one) => Object.keys(one))).toEqual([
      ["file", "language", "repository"],
      ["file", "language", "repository"],
    ]);
    expect(read.scans[0]?.repository).toEqual(
      RepositoryWire.of(Repository.join([])),
    );
    expect(read.notices).toEqual([
      "scan.go.json has schema_version 9; this viewer reads 7",
    ]);
  });

  it("names exactly the two refused files among three, in input order", () => {
    const { port } = portOf();
    const read = port.structure([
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

describe("ScanDocumentsAdapter.file", () => {
  it("reports the read stage when the port cannot read the file", () => {
    const { port } = portOf();
    const read = port.file(ScanLocation.of("missing.json"), { validate: true });

    expect(read).toEqual({
      ok: false,
      stage: "read",
      detail: "no such file missing.json",
    });
  });

  it("reports the parse stage for text that is not JSON", () => {
    const { port } = portOf({ "bad.json": "{" });
    const read = port.file(ScanLocation.of("bad.json"), { validate: false });

    expect(read.ok).toBe(false);
    expect(read.ok === false && read.stage).toBe("parse");
  });

  it("selects the port mode from validate", () => {
    const { port, modes } = portOf({ "a.json": scan(7) });

    expect(
      port.file(ScanLocation.of("a.json"), {
        validate: true,
      }).ok,
    ).toBe(true);
    expect(modes).toHaveLength(1);
    expect(modes[0]).toBe("validated");

    expect(
      port.file(ScanLocation.of("a.json"), {
        validate: false,
      }).ok,
    ).toBe(true);
    expect(modes).toHaveLength(2);
    expect(modes[1]).toBe("unchecked");
  });
});

describe("ScanDocumentsAdapter.repositoryOf", () => {
  it("hands the port each accepted scan's language in order", () => {
    const { port } = portOf();

    port.repositoryOf([
      { file: "scan.python.json", text: scan(7) },
      { file: "scan.typescript.json", text: scan(7) },
    ]);

    expect(port.languages.at(-1)).toEqual(["python", "typescript"]);
  });
});
