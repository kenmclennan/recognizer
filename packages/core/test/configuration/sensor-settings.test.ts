import { describe, expect, it } from "vitest";
import { SensorSettings } from "../../src/domain/configuration/config.entity.js";
import { InvalidEntity } from "../../src/domain/invalid-entity.js";
import { PluginProgram } from "../../src/domain/plugins/plugin-program.value-object.js";

describe("sensorSettingsOf", () => {
  it("gives no settings for a null config", () => {
    expect(SensorSettings.of(null, "crap", JSON).values()).toEqual({});
  });

  it("reads the settings a registration carries in its command", () => {
    const config = {
      sensors: {
        crap: {
          command: [
            new PluginProgram("sensor", "crap").text(),
            "--settings",
            '{"a":1}',
          ],
        },
      },
    };

    expect(SensorSettings.of(config, "crap", JSON).values()).toEqual({
      a: 1,
    });
  });

  it("gives no settings for a registration of a different program", () => {
    const config = {
      sensors: {
        crap: { command: ["other-program", "--settings", '{"a":1}'] },
      },
    };

    expect(SensorSettings.of(config, "crap", JSON).values()).toEqual({});
  });

  it("reports a settings value that is not JSON rather than giving no settings", () => {
    const config = {
      sensors: {
        crap: {
          command: [
            new PluginProgram("sensor", "crap").text(),
            "--settings",
            "{nope",
          ],
        },
      },
    };

    expect(() => SensorSettings.of(config, "crap", JSON).values()).toThrow(
      InvalidEntity,
    );
  });

  it("gives no settings when the settings value is an array", () => {
    const config = {
      sensors: {
        crap: {
          command: [
            new PluginProgram("sensor", "crap").text(),
            "--settings",
            "[1,2]",
          ],
        },
      },
    };

    expect(SensorSettings.of(config, "crap", JSON).values()).toEqual({});
  });

  it("returns a plain settings object as it is", () => {
    const config = { sensors: { crap: { threshold: 3 } } };

    expect(SensorSettings.of(config, "crap", JSON).values()).toEqual({
      threshold: 3,
    });
  });

  it("gives no settings for an entry that is off", () => {
    expect(
      SensorSettings.of({ sensors: { crap: "off" } }, "crap", JSON).values(),
    ).toEqual({});
  });
});
