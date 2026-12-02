import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BaselineAdapter,
  BaselineUnreadable,
  parseBaseline,
} from "../src/adapters/filesystem/baseline-adapter.js";
import { nodeIo } from "../src/cli.js";
import { InputError } from "../src/errors.js";
import { REPO } from "./helpers.js";
import { FakeIo } from "./support/fake-io.js";

const ROOT = "/repo";

const PATH = `${ROOT}/.recognizer/baselines/violations.json`;
const VALID = `${JSON.stringify({
  schema_version: 1,
  violations: [
    { from: "a.py", to: "b.py", kind: "depends" },
    { from: "c.py", to: "d.py", kind: "depends" },
  ],
})}\n`;

function withFile(text: string): FakeIo {
  const io = new FakeIo();

  io.files.writeFile(PATH, text);

  return io;
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }

  return undefined;
}

describe("the baseline adapter", () => {
  it("reads_writes_and_reports_the_baseline_file", () => {
    const io = withFile(VALID);
    const baselines = new BaselineAdapter(io);

    expect(baselines.exists(PATH)).toBe(true);
    expect(baselines.exists(`${ROOT}/missing.json`)).toBe(false);

    const entries = baselines.read(PATH);

    expect(entries).toHaveLength(2);

    baselines.write(PATH, entries.slice(1));

    expect(baselines.read(PATH)).toEqual(entries.slice(1));
  });

  it("an invalid or unreadable baseline throws the message the check command shows", () => {
    const io = withFile("{");
    const baselines = new BaselineAdapter(io);

    expect(() => baselines.read(PATH)).toThrow(/^baseline is not valid JSON: /);

    const invalid = thrownBy(() => baselines.read(PATH));

    expect(invalid).toBeInstanceOf(InputError);
    expect(invalid).not.toBeInstanceOf(BaselineUnreadable);

    expect(() => baselines.read(`${ROOT}/missing.json`)).toThrow(
      `cannot read baseline file: ${ROOT}/missing.json`,
    );

    const unreadable = thrownBy(() => baselines.read(`${ROOT}/missing.json`));

    expect(unreadable).toBeInstanceOf(BaselineUnreadable);
    expect((unreadable as BaselineUnreadable).reason).not.toBe("");
    expect((unreadable as BaselineUnreadable).messages).toEqual([
      `cannot read baseline file: ${ROOT}/missing.json`,
    ]);
  });

  it("reads the committed check baseline as parseBaseline does", () => {
    const text = readFileSync(
      new URL(
        "../../../fixtures/check/.recognizer/baselines/violations.json",
        import.meta.url,
      ),
      "utf8",
    );
    const io = withFile(text);
    const entries = new BaselineAdapter(io).read(PATH);

    expect(entries.length).toBeGreaterThan(0);
    expect(entries).toEqual(parseBaseline(text));
  });

  it("hashes_the_baseline_file_under_the_root_as_its_text", () => {
    const io = withFile(VALID);

    expect(new BaselineAdapter(io).hash(ROOT)).toBe(sha256(VALID));
  });

  it("hashes_an_absent_baseline_file_as_empty_text", () => {
    expect(new BaselineAdapter(new FakeIo()).hash(ROOT)).toBe(sha256(""));
  });

  it("hashes_the_committed_check_fixture_baseline_as_its_text", () => {
    const root = join(REPO, "fixtures/check");
    const text = readFileSync(
      join(root, ".recognizer/baselines/violations.json"),
      "utf8",
    );
    const hash = new BaselineAdapter(nodeIo()).hash(root);

    expect(hash).toBe(sha256(text));
    expect(hash).not.toBe(sha256(""));
  });
});
