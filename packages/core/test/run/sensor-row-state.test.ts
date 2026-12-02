import { describe, expect, it } from "vitest";
import { sensorRowStateOf } from "../../src/index.js";

const NOTHING = {
  registered: true,
  unreadable: false,
  read: false,
  stale: false,
  scanned: false,
};

describe("a sensor's row state", () => {
  it("an unreadable findings file is failed", () => {
    expect(sensorRowStateOf({ ...NOTHING, unreadable: true })).toBe("failed");
  });

  it("an unreadable findings file is failed even when a readable one is also held", () => {
    expect(sensorRowStateOf({ ...NOTHING, unreadable: true, read: true })).toBe(
      "failed",
    );
  });

  it("a readable file whose document is stale is stale", () => {
    expect(sensorRowStateOf({ ...NOTHING, read: true, stale: true })).toBe(
      "stale",
    );
  });

  it("a readable file whose document is current is ran", () => {
    expect(sensorRowStateOf({ ...NOTHING, read: true })).toBe("ran");
  });

  it("a registered sensor with nothing read is not run", () => {
    expect(sensorRowStateOf(NOTHING)).toBe("not run");
  });

  it("an unregistered sensor with nothing read is off", () => {
    expect(sensorRowStateOf({ ...NOTHING, registered: false })).toBe("off");
  });
});
