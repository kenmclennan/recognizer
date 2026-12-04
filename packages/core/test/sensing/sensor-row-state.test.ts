import { describe, expect, it } from "vitest";
import {
  type Measured,
  SensorRowFacts,
  Staleness,
  TestsDigest,
} from "../../src/index.js";
import { repositoryOf } from "../fakes/repository-of.js";

const STALENESS = new Staleness(
  repositoryOf({ a: "ha" }, []),
  TestsDigest.NONE,
);
const CURRENT: Measured = { inputs: { a: "ha" } };
const OUTDATED: Measured = { inputs: { a: "old" } };

describe("a sensor's row state", () => {
  it("an unreadable findings file is failed", () => {
    expect(
      new SensorRowFacts(true, true, null).stateWithin(STALENESS, false),
    ).toBe("failed");
  });

  it("an unreadable findings file is failed even when a readable one is also held", () => {
    expect(
      new SensorRowFacts(true, true, CURRENT).stateWithin(STALENESS, true),
    ).toBe("failed");
  });

  it("a readable file whose document is stale is stale", () => {
    expect(
      new SensorRowFacts(true, false, OUTDATED).stateWithin(STALENESS, true),
    ).toBe("stale");
  });

  it("a readable file whose document is current is ran", () => {
    expect(
      new SensorRowFacts(true, false, CURRENT).stateWithin(STALENESS, true),
    ).toBe("ran");
  });

  it("a registered sensor with nothing read is not run", () => {
    expect(
      new SensorRowFacts(true, false, null).stateWithin(STALENESS, false),
    ).toBe("not run");
  });

  it("a registered sensor with nothing read in a scanned repository is stale", () => {
    expect(
      new SensorRowFacts(true, false, null).stateWithin(STALENESS, true),
    ).toBe("stale");
  });

  it("an unregistered sensor with nothing read is off", () => {
    expect(
      new SensorRowFacts(false, false, null).stateWithin(STALENESS, true),
    ).toBe("off");
  });
});
