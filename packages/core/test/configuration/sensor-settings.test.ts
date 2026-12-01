import { describe, expect, it } from "vitest";
import { sensorSettingsOf } from "../../src/domain/configuration/config.js";
import { sensorProgramName } from "../../src/domain/sensor-program.js";

describe("sensorSettingsOf", () => {
  it("gives no settings for a null config", () => {
    expect(sensorSettingsOf(null, "crap")).toEqual({});
  });

  it("reads the settings a registration carries in its command", () => {
    const config = {
      sensors: {
        crap: {
          command: [sensorProgramName("crap"), "--settings", '{"a":1}'],
        },
      },
    };

    expect(sensorSettingsOf(config, "crap")).toEqual({ a: 1 });
  });

  it("gives no settings for a registration of a different program", () => {
    const config = {
      sensors: {
        crap: { command: ["other-program", "--settings", '{"a":1}'] },
      },
    };

    expect(sensorSettingsOf(config, "crap")).toEqual({});
  });

  it("gives no settings when the settings value is not JSON", () => {
    const config = {
      sensors: {
        crap: { command: [sensorProgramName("crap"), "--settings", "{nope"] },
      },
    };

    expect(sensorSettingsOf(config, "crap")).toEqual({});
  });

  it("gives no settings when the settings value is an array", () => {
    const config = {
      sensors: {
        crap: { command: [sensorProgramName("crap"), "--settings", "[1,2]"] },
      },
    };

    expect(sensorSettingsOf(config, "crap")).toEqual({});
  });

  it("returns a plain settings object as it is", () => {
    const config = { sensors: { crap: { threshold: 3 } } };

    expect(sensorSettingsOf(config, "crap")).toEqual({ threshold: 3 });
  });

  it("gives no settings for an entry that is off", () => {
    expect(sensorSettingsOf({ sensors: { crap: "off" } }, "crap")).toEqual({});
  });
});
