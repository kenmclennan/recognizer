import { describe, expect, it } from "vitest";
import {
  type CheckpointFacts,
  checkpointReplaces,
  isCheckpoint,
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

describe("checkpointReplaces", () => {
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
    expect(checkpointReplaces(existing, incoming)).toBe(expected);
  });
});

describe("isCheckpoint", () => {
  it.each<[string, CheckpointFacts, boolean]>([
    ["partial alone", partial(1), true],
    ["stopped alone", stopped(1), true],
    ["both", { partial: { measured: 1 }, stopped: { measured: 1 } }, true],
    ["counts alone", complete(1), false],
    ["an empty document", {}, false],
  ])("is decided for %s", (_title, document, expected) => {
    expect(isCheckpoint(document)).toBe(expected);
  });
});
