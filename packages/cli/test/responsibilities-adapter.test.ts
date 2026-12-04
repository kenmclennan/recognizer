import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import {
  InvalidRequest,
  RepositoryRoot,
  Responsibilities,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { ResponsibilitiesAdapter } from "../src/adapters/filesystem/responsibilities-adapter.js";
import { nodeIo } from "../src/cli.js";
import { REPO } from "./helpers.js";

const EXAMPLES = join(REPO, "schema/responsibilities-examples");

function rootWith(text: string | null): string {
  const root = makeTempDir("recognizer-responsibilities-");

  mkdirSync(join(root, ".recognizer"), { recursive: true });

  if (text !== null) {
    nodeIo().writeFile(join(root, ".recognizer/responsibilities.json"), text);
  }

  return root;
}

describe("the responsibilities adapter", () => {
  it("reads an empty set when the file is absent", () => {
    const adapter = new ResponsibilitiesAdapter(nodeIo());

    expect(adapter.read(RepositoryRoot.of(rootWith(null))).ids()).toEqual([]);
  });

  it("reports no modified time when the file is absent", () => {
    const stamped = new ResponsibilitiesAdapter(nodeIo()).readWithTime(
      RepositoryRoot.of(rootWith(null)),
    );

    expect(stamped.modifiedAtMs).toBeNull();
  });

  it("reports the modified time of the file it read", () => {
    const root = rootWith(
      readFileSync(join(EXAMPLES, "valid", "one.json"), "utf8"),
    );
    const file = join(root, ".recognizer/responsibilities.json");
    const stamped = new ResponsibilitiesAdapter(nodeIo()).readWithTime(
      RepositoryRoot.of(root),
    );

    expect(stamped.responsibilities.ids()).toHaveLength(1);
    expect(stamped.modifiedAtMs).toBe(Math.floor(statSync(file).mtimeMs));
  });

  it.each(readdirSync(join(EXAMPLES, "valid")))("reads %s", (file) => {
    const root = rootWith(readFileSync(join(EXAMPLES, "valid", file), "utf8"));
    const lines = new ResponsibilitiesAdapter(nodeIo()).read(
      RepositoryRoot.of(root),
    );

    expect(lines.ids()).toHaveLength(file === "one.json" ? 1 : 0);
  });

  it.each(readdirSync(join(EXAMPLES, "invalid")))("refuses %s", (file) => {
    const root = rootWith(
      readFileSync(join(EXAMPLES, "invalid", file), "utf8"),
    );
    const read = () =>
      new ResponsibilitiesAdapter(nodeIo()).read(RepositoryRoot.of(root));

    expect(read).toThrow(InvalidRequest);
    expect(read).toThrow(/^responsibilities/);
  });

  it("refuses text that is not JSON", () => {
    const root = rootWith("{nope");

    expect(() =>
      new ResponsibilitiesAdapter(nodeIo()).read(RepositoryRoot.of(root)),
    ).toThrow(/^responsibilities is not valid JSON: /);
  });

  it("writes sorted ids, ordered keys, two-space indent and a trailing newline through a rename", () => {
    const root = rootWith(null);
    const adapter = new ResponsibilitiesAdapter(nodeIo());
    const hash = "a".repeat(64);
    const lines = new Responsibilities()
      .with("b.py", {
        line: "Second.",
        sourceHash: hash,
        describer: ["d", "{request}"],
        version: "v1",
      })
      .with("a.py", {
        line: "First.",
        sourceHash: hash,
        describer: ["d", "{request}"],
        version: "v1",
      });
    adapter.write(RepositoryRoot.of(root), lines);

    const entry = (line: string) =>
      `      "line": "${line}",\n      "source_hash": "${hash}",\n      "describer": [\n        "d",\n        "{request}"\n      ],\n      "version": "v1"\n`;

    expect(
      readFileSync(join(root, ".recognizer/responsibilities.json"), "utf8"),
    ).toBe(
      `{\n  "schema_version": 1,\n  "modules": {\n    "a.py": {\n${entry("First.")}    },\n    "b.py": {\n${entry("Second.")}    }\n  }\n}\n`,
    );
    expect(
      existsSync(join(root, ".recognizer/responsibilities.json.tmp")),
    ).toBe(false);
    expect(adapter.read(RepositoryRoot.of(root)).ids()).toEqual([
      "a.py",
      "b.py",
    ]);
  });

  it("hashes the text of the file it holds", () => {
    const root = rootWith("{}\n");

    expect(
      new ResponsibilitiesAdapter(nodeIo()).digest(RepositoryRoot.of(root))
        .value,
    ).toBe(createHash("sha256").update("{}\n", "utf8").digest("hex"));
  });

  it("hashes an absent file as empty text", () => {
    expect(
      new ResponsibilitiesAdapter(nodeIo()).digest(
        RepositoryRoot.of(rootWith(null)),
      ).value,
    ).toBe(createHash("sha256").update("", "utf8").digest("hex"));
  });

  it("hashes every committed example as its own text", () => {
    const files = readdirSync(join(EXAMPLES, "valid"));

    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const text = readFileSync(join(EXAMPLES, "valid", file), "utf8");

      expect(
        new ResponsibilitiesAdapter(nodeIo()).digest(
          RepositoryRoot.of(rootWith(text)),
        ).value,
      ).toBe(createHash("sha256").update(text, "utf8").digest("hex"));
    }
  });
});
