import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RepositoryRoot } from "@recognizer/core";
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
const REPOSITORY = RepositoryRoot.of(ROOT);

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
    const loaded = baselines.load(REPOSITORY);

    expect(loaded.present).toBe(true);
    expect(loaded.location).toBe(PATH);
    expect(baselines.load(RepositoryRoot.of("/missing")).present).toBe(false);

    const entries = loaded.entries;

    expect(entries).toHaveLength(2);

    baselines.save(REPOSITORY, loaded.without(entries.slice(0, 1)));

    expect(baselines.load(REPOSITORY).entries).toEqual(entries.slice(1));
  });

  it("an invalid or unreadable baseline throws the message the check command shows", () => {
    const io = withFile("{");
    const baselines = new BaselineAdapter(io);

    expect(() => baselines.load(REPOSITORY)).toThrow(
      /^baseline is not valid JSON: /,
    );

    const invalid = thrownBy(() => baselines.load(REPOSITORY));

    expect(invalid).toBeInstanceOf(InputError);
    expect(invalid).not.toBeInstanceOf(BaselineUnreadable);

    io.readFile = () => {
      throw new Error("permission denied");
    };

    expect(() => baselines.load(REPOSITORY)).toThrow(
      `cannot read baseline file: ${PATH}`,
    );

    const unreadable = thrownBy(() => baselines.load(REPOSITORY));

    expect(unreadable).toBeInstanceOf(BaselineUnreadable);
    expect((unreadable as BaselineUnreadable).reason).not.toBe("");
    expect((unreadable as BaselineUnreadable).messages).toEqual([
      `cannot read baseline file: ${PATH}`,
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
    const entries = new BaselineAdapter(io).load(REPOSITORY).entries;

    expect(entries.length).toBeGreaterThan(0);
    expect(entries).toEqual(parseBaseline(text));
  });

  it("hashes_the_baseline_file_under_the_root_as_its_text", () => {
    const io = withFile(VALID);

    expect(new BaselineAdapter(io).digest(REPOSITORY).value).toBe(
      sha256(VALID),
    );
  });

  it("loads and saves the file it was given instead of the repository's own", () => {
    const io = withFile(VALID);
    const elsewhere = new BaselineAdapter(io, `${ROOT}/other.json`);

    expect(elsewhere.load(REPOSITORY).present).toBe(false);
    expect(elsewhere.load(REPOSITORY).location).toBe(`${ROOT}/other.json`);

    elsewhere.save(
      REPOSITORY,
      elsewhere
        .load(REPOSITORY)
        .initialisedWith([{ from: "a.py", to: "b.py", kind: "depends" }]),
    );

    expect(io.files.readFile(`${ROOT}/other.json`)).toContain('"a.py"');
    expect(new BaselineAdapter(io).load(REPOSITORY).entries).toHaveLength(2);
  });

  it("hashes_an_absent_baseline_file_as_empty_text", () => {
    expect(new BaselineAdapter(new FakeIo()).digest(REPOSITORY).value).toBe(
      sha256(""),
    );
  });

  it("hashes_the_committed_check_fixture_baseline_as_its_text", () => {
    const root = join(REPO, "fixtures/check");
    const text = readFileSync(
      join(root, ".recognizer/baselines/violations.json"),
      "utf8",
    );
    const hash = new BaselineAdapter(nodeIo()).digest(
      RepositoryRoot.of(root),
    ).value;

    expect(hash).toBe(sha256(text));
    expect(hash).not.toBe(sha256(""));
  });
});
