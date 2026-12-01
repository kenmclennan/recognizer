import { describe, expect, it } from "vitest";
import { epochOfLstart } from "../src/adapters/plugins/process-starts-adapter.js";

describe("epochOfLstart", () => {
  it("epochOfLstart reads the day and month in either order", () => {
    expect(epochOfLstart("Thu Nov 12 09:00:05 2026")).toBe(
      Date.UTC(2026, 10, 12, 9, 0, 5) / 1000,
    );
    expect(epochOfLstart("Thu 12 Nov 09:00:05 2026")).toBe(
      Date.UTC(2026, 10, 12, 9, 0, 5) / 1000,
    );
    expect(epochOfLstart("Thu Nov  5 09:00:06 2026")).toBe(
      Date.UTC(2026, 10, 5, 9, 0, 6) / 1000,
    );
  });

  it("reads nothing from text that is not an lstart", () => {
    expect(epochOfLstart("")).toBeNull();
    expect(epochOfLstart("Thu Foo 12 09:00:05 2026")).toBeNull();
    expect(epochOfLstart("Thu Nov 12 09:00 2026")).toBeNull();
  });
});
