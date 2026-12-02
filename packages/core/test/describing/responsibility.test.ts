import { describe, expect, it } from "vitest";
import {
  DescriberRef,
  InvalidResponsibility,
  Responsibilities,
  type Responsibility,
} from "../../src/index.js";

function lineStatus(
  entry: Responsibility | undefined,
  hash: string,
  command: string[],
  version: string,
) {
  return new DescriberRef(command, version).statusOf(entry, hash);
}

const HASH = "a".repeat(64);
const entry = {
  line: "Places orders.",
  sourceHash: HASH,
  describer: ["node", "x"],
  version: "v1",
};

describe("DescriberRef.statusOf", () => {
  it("is missing without an entry", () => {
    expect(lineStatus(undefined, HASH, ["node", "x"], "v1")).toEqual({
      status: "missing",
    });
  });

  it("is current while hash, describer and version match", () => {
    expect(lineStatus(entry, HASH, ["node", "x"], "v1")).toEqual({
      status: "current",
    });
  });

  it("lists every differing reason in order", () => {
    expect(lineStatus(entry, "b".repeat(64), ["node", "y"], "v2")).toEqual({
      status: "out-of-date",
      reasons: ["source", "describer", "version"],
    });
  });
});

describe("DescriberRef.statusOf and the recorded model", () => {
  const recorded = (version: string, command: string[]) => ({
    line: "Places orders.",
    sourceHash: "h",
    describer: command,
    version,
  });
  const named = ["x", "--model", "{model}", "{request}"];

  it("keeps a v1+sonnet line current for a {model} command", () => {
    expect(lineStatus(recorded("v1+sonnet", named), "h", named, "v1")).toEqual({
      status: "current",
    });
  });

  it("outdates a v1+sonnet line for a command without {model}", () => {
    expect(lineStatus(recorded("v1+sonnet", ["x"]), "h", ["x"], "v1")).toEqual({
      status: "out-of-date",
      reasons: ["version"],
    });
  });

  it("outdates a line whose base version or source changed", () => {
    expect(lineStatus(recorded("v1+sonnet", named), "h", named, "v2")).toEqual({
      status: "out-of-date",
      reasons: ["version"],
    });
    expect(lineStatus(recorded("v1+sonnet", named), "z", named, "v1")).toEqual({
      status: "out-of-date",
      reasons: ["source"],
    });
  });
});

describe("Responsibilities.line", () => {
  const fields = {
    line: "Places orders.",
    sourceHash: HASH,
    describer: ["node", "x"],
    version: "v1",
  };

  it("returns an entity with a copy of the describer", () => {
    const made = Responsibilities.line(fields);

    expect(made).toEqual(fields);
    expect(made.describer).not.toBe(fields.describer);
  });

  it.each([
    ["a line with a newline", { line: "a\nb" }],
    ["a blank line", { line: "   " }],
    ["a 63-character hash", { sourceHash: "a".repeat(63) }],
    ["an uppercase hash", { sourceHash: "A".repeat(64) }],
    ["an empty describer", { describer: [] }],
    ["an empty describer item", { describer: ["node", ""] }],
    ["an empty version", { version: "" }],
  ])("rejects %s", (_, patch) => {
    expect(() => Responsibilities.line({ ...fields, ...patch })).toThrow(
      InvalidResponsibility,
    );
  });
});
