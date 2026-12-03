import { describe, expect, it } from "vitest";
import {
  buildFreshness,
  FreshnessScope,
  type Measured,
  SensorRowFacts,
} from "../../src/index.js";
import { repositoryOf } from "../fakes/repository-of.js";

function scopeOver(hashes: Record<string, string>) {
  const repository = repositoryOf(hashes, []);

  return FreshnessScope.of(
    Object.keys(hashes),
    repository,
    buildFreshness(repository, null),
  );
}

const SCANNED = scopeOver({ a: "ha" });
const UNSCANNED = scopeOver({});
const CURRENT: Measured = { inputs: { a: "ha" } };
const OUTDATED: Measured = { inputs: { a: "old" } };

describe("a sensor's row state", () => {
  it("an unreadable findings file is failed", () => {
    expect(
      new SensorRowFacts(true, true, null, false).stateWithin(UNSCANNED),
    ).toBe("failed");
  });

  it("an unreadable findings file is failed even when a readable one is also held", () => {
    expect(
      new SensorRowFacts(true, true, CURRENT, false).stateWithin(SCANNED),
    ).toBe("failed");
  });

  it("a readable file whose document is stale is stale", () => {
    expect(
      new SensorRowFacts(true, false, OUTDATED, false).stateWithin(SCANNED),
    ).toBe("stale");
  });

  it("a readable file whose document is current is ran", () => {
    expect(
      new SensorRowFacts(true, false, CURRENT, false).stateWithin(SCANNED),
    ).toBe("ran");
  });

  it("a registered sensor with nothing read is not run", () => {
    expect(
      new SensorRowFacts(true, false, null, false).stateWithin(UNSCANNED),
    ).toBe("not run");
  });

  it("a registered sensor with nothing read in a scanned repository is stale", () => {
    expect(
      new SensorRowFacts(true, false, null, false).stateWithin(SCANNED),
    ).toBe("stale");
  });

  it("an unregistered sensor with nothing read is off", () => {
    expect(
      new SensorRowFacts(false, false, null, false).stateWithin(SCANNED),
    ).toBe("off");
  });
});
