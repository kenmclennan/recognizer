import { describe, expect, it } from "vitest";
import { SensorConfigEntry, SensorsSection } from "../../src/index.js";

function withSensor(name: string, entry: unknown) {
  return { sensors: { [name]: entry } };
}

describe("a sensors entry", () => {
  it.each([
    ["an empty mapping", {}],
    ["a mapping of settings", { threshold: 0.9 }],
  ])("is a settings mapping given %s", (_name, entry) => {
    expect(
      SensorsSection.of(withSensor("crap", entry))
        .entry("crap")
        .isSettingsMapping(),
    ).toBe(true);
  });

  it.each([
    ["a command", { command: ["x"] }],
    ["a list", []],
    ["null", null],
    ["false", false],
    ["a string", "off"],
  ])("is not a settings mapping given %s", (_name, entry) => {
    expect(
      SensorsSection.of(withSensor("crap", entry))
        .entry("crap")
        .isSettingsMapping(),
    ).toBe(false);
  });

  it("is not a settings mapping when the sensor is absent", () => {
    expect(
      SensorsSection.of(withSensor("crap", {}))
        .entry("mutation")
        .isSettingsMapping(),
    ).toBe(false);
  });

  it("gives its settings without the retired manifest key", () => {
    expect(
      SensorsSection.of(withSensor("crap", { threshold: 0.9, manifest: ["x"] }))
        .entry("crap")
        .settings(),
    ).toEqual({ threshold: 0.9 });
  });

  it("gives no settings for an entry with a command", () => {
    expect(
      SensorsSection.of(withSensor("crap", { command: ["x"], threshold: 1 }))
        .entry("crap")
        .settings(),
    ).toEqual({});
  });
});

describe("a registered sensors entry", () => {
  it("gives its command list", () => {
    expect(
      new SensorConfigEntry({
        command: ["tally-tool", "run"],
      }).command(),
    ).toEqual(["tally-tool", "run"]);
  });

  it.each([
    ["a settings mapping", { threshold: 0.9 }],
    ["a command that is not a list", { command: "tally-tool" }],
    ["off", "off"],
  ])("gives no command given %s", (_name, entry) => {
    expect(new SensorConfigEntry(entry).command()).toBeNull();
  });
});
