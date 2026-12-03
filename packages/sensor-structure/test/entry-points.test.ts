import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../../cli/test/helpers.js";
import { BEHAVIOUR } from "../../cli/test/language-behaviour-fixture.js";
import { EntryPointSpecification } from "../src/domain/measurement/structure/entry-point.specification.js";

const CASES = JSON.parse(
  readFileSync(join(REPO, "fixtures/sensors/entry-points.json"), "utf8"),
) as { id: string; entry_points: string[]; expected: boolean }[];

describe("isEntryPoint against the shared sensor fixture", () => {
  it.each(CASES)("$id with $entry_points", (item) => {
    expect(
      new EntryPointSpecification(
        [],
        item.entry_points,
        BEHAVIOUR,
      ).isSatisfiedBy(item.id, false),
    ).toBe(item.expected);
  });
});
