import { describe, expect, it } from "vitest";
import { untilHolds } from "../app-harness";

describe("untilHolds", () => {
  it("names the wait that did not hold", async () => {
    let calls = 0;

    const failure = await untilHolds(
      { signal: () => Promise.resolve() },
      () => {
        calls += 1;

        return undefined;
      },
      1,
      "crap to read current",
    ).then(
      () => null,
      (error: unknown) => error as Error,
    );

    expect(calls).toBeGreaterThan(0);
    expect(failure?.message).toContain("waiting for crap to read current");
    expect(failure?.message).toContain("did not hold within");
    expect(failure?.cause).toBeInstanceOf(Error);
  });
});
