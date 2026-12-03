import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../../cli/test/helpers.js";
import { BEHAVIOUR } from "../../cli/test/language-behaviour-fixture.js";
import { validatedRepository as validateScan } from "../../cli/test/repository-from.js";
import { LongFunctionFindings } from "../src/domain/measurement/structure/long-function-findings.value-object.js";

const scan = validateScan(
  JSON.parse(
    readFileSync(join(REPO, "fixtures/csharp/expected-scan.json"), "utf8"),
  ),
);

const PLACE =
  "long_function:src/Shop.Application/OrderService.cs::OrderService.Place";

describe("long_function over a committed scan", () => {
  it("measures the body of a method whose braces sit on their own lines", () => {
    const at = (limit: number) =>
      new LongFunctionFindings(scan, null, BEHAVIOUR)
        .warnings(limit)
        .find((record) => record.id === PLACE);

    expect(at(5)).toBeUndefined();
    expect(at(3)?.summary).toBe(
      "OrderService.Place has a 4-line body, over the limit of 3",
    );
  });
});
