import { describe, expect, it } from "vitest";
import { IdlePhases } from "../../src/domain/run/idle-phases.value-object.js";

describe("idlePhases and nothingRanText", () => {
  const asked = (changes: object) => ({
    describe: true,
    sensors: ["crap"],
    ran: null,
    commit: null,
    ...changes,
  });

  it.each([
    [
      "every requested phase ran",
      asked({ ran: ["extract", "describe", "sense"], commit: "abc" }),
      [],
      "",
    ],
    [
      "describe and sense did not run",
      asked({ ran: ["extract"], commit: "abc" }),
      [
        { phase: "describe", cause: "no-entries" },
        { phase: "sense", cause: "no-entries" },
      ],
      "describe did not run: it ran no entries; sense did not run: it ran no entries",
    ],
    [
      "nothing was requested",
      asked({ describe: false, sensors: [], ran: ["extract"], commit: "abc" }),
      [],
      "",
    ],
    ["no summary was written", asked({}), [], ""],
    [
      "sense found a commit and still ran no entries",
      asked({ ran: ["extract", "describe"], commit: "abc" }),
      [{ phase: "sense", cause: "no-entries" }],
      "sense did not run: it ran no entries",
    ],
  ] as const)("%s", (_name, record, idle, text) => {
    const phases = IdlePhases.of(record as never);

    expect(phases.phases()).toEqual(idle);
    expect(phases.nothingRanText()).toBe(text);
  });

  it("asks for describe and sense in the record whose summary is missing", () => {
    const record = asked({});

    expect(record.describe).toBe(true);
    expect(record.sensors.length).toBeGreaterThan(0);
    expect(record.ran).toBeNull();
  });
});
