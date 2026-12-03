import { describe, expect, it } from "vitest";
import {
  Checkpoint,
  type CheckpointFacts,
  Replacement,
} from "../../src/index.js";

const complete = (measured: number): CheckpointFacts => ({
  counts: { measured },
});
const partial = (measured: number): CheckpointFacts => ({
  partial: { measured },
});
const stopped = (measured: number): CheckpointFacts => ({
  stopped: { measured },
});

describe("a checkpoint replaces", () => {
  const rows: [string, CheckpointFacts | null, CheckpointFacts, boolean][] = [
    ["no existing output", null, partial(0), true],
    [
      "a complete 10 against a checkpoint of 0",
      complete(10),
      partial(0),
      false,
    ],
    [
      "a complete 10 against a checkpoint of 9",
      complete(10),
      partial(9),
      false,
    ],
    [
      "a complete 10 against a checkpoint of 10",
      complete(10),
      partial(10),
      true,
    ],
    [
      "a complete 10 against a checkpoint of 11",
      complete(10),
      partial(11),
      true,
    ],
    ["a complete output with no count", {}, partial(0), true],
    ["a checkpoint with no count", complete(10), { partial: undefined }, true],
    ["an existing partial of 5 against 0", partial(5), partial(0), true],
    ["an existing stopped of 5 against 0", stopped(5), partial(0), true],
    [
      "a stopped incoming of 9 under a complete 10",
      complete(10),
      stopped(9),
      false,
    ],
    [
      "a partial incoming of 9 under a complete 10",
      complete(10),
      partial(9),
      false,
    ],
  ];

  it.each(rows)("%s", (_title, existing, incoming, expected) => {
    expect(new Checkpoint(incoming).replaces(existing)).toBe(expected);
  });
});

describe("a checkpoint", () => {
  it.each<[string, CheckpointFacts, boolean]>([
    ["partial alone", partial(1), true],
    ["stopped alone", stopped(1), true],
    ["both", { partial: { measured: 1 }, stopped: { measured: 1 } }, true],
    ["counts alone", complete(1), false],
    ["an empty document", {}, false],
  ])("is decided for %s", (_title, document, expected) => {
    expect(new Checkpoint(document).isCheckpoint()).toBe(expected);
  });
});

describe("an unguarded replacement", () => {
  it.each<[string, CheckpointFacts | null, CheckpointFacts]>([
    ["no existing output", null, complete(1)],
    ["a stored complete 10 against an incoming 0", complete(10), complete(0)],
    ["a stored checkpoint", partial(5), complete(0)],
    ["an incoming empty document", complete(10), {}],
  ])("replaces for %s", (_title, existing, incoming) => {
    expect(Replacement.ALWAYS.allows(() => existing, incoming)).toBe(true);
  });

  it("never reads the existing output", () => {
    const unread = (): CheckpointFacts | null => {
      throw new Error("the existing output was read");
    };

    expect(Replacement.ALWAYS.allows(unread, complete(0))).toBe(true);
  });
});
