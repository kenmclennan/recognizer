import { describe, expect, it } from "vitest";
import { SelectSensorsUseCase } from "../../src/application/sensing/select-sensors/select-sensors.use-case.js";
import { SensorSelectionService } from "../../src/application/sensing/services/sensor-selection.service.js";
import {
  InvalidRequest,
  type PluginLimits,
  Registration,
  RegistrationFileName,
  RepositoryRoot,
  type SensorRequest,
  type SensorSelection,
} from "../../src/index.js";
import { createFakes } from "../fakes/container.js";

const NO_SENSORS =
  "no sensors are registered: register one with recognizer plugin register <program|path>";

function world(...registered: string[]) {
  const fakes = createFakes();

  for (const name of registered) {
    const command = [`/registered/${name}`];

    fakes.pluginRegistrations.place(
      "user",
      new RegistrationFileName("sensor", name).text(),
      new Registration({
        kind: "sensor",
        name,
        command,
        manifest: [...command, "manifest"],
      }).serialized(),
      1,
    );
  }

  const selection = new SensorSelectionService(fakes.catalog);
  const select = (sense: null | "all" | SensorRequest[]): SensorSelection =>
    new SelectSensorsUseCase(selection).select({
      root: RepositoryRoot.of("/work/repository"),
      config: fakes.config.run(),
      limits: {} as PluginLimits,
      sense,
    });

  return { fakes, select };
}

function refusal(run: () => unknown): string[] {
  try {
    run();
  } catch (error) {
    if (error instanceof InvalidRequest) {
      return error.messages;
    }

    throw error;
  }

  return [];
}

describe("selectSensors over the registry", () => {
  it("runs every registered sensor in every repository", () => {
    const { fakes, select } = world("gamma", "alpha", "beta");

    fakes.config.sensorSettingsByName = { alpha: { depth: 2 } };

    expect(select("all").selected.map((one) => one.name)).toEqual([
      "alpha",
      "beta",
      "gamma",
    ]);
  });

  it("builds the run command from the registration words and the config settings", () => {
    const { fakes, select } = world("alpha", "beta");

    fakes.config.sensorSettingsByName = { alpha: { depth: 2 } };

    const [alpha, beta] = select("all").selected;

    expect(alpha?.command).toEqual([
      "/registered/alpha",
      "run",
      "--repository",
      "{repository}",
      "--commit",
      "{commit}",
      "--output",
      "{output}",
      "--settings",
      '{"depth":2}',
    ]);
    expect(beta?.command.slice(-2)).toEqual(["--settings", "{}"]);
    expect(beta?.manifest).toEqual(["/registered/beta", "manifest"]);
  });

  it("refuses a sensor that is not registered", () => {
    const { select } = world("a");

    expect(refusal(() => select([{ name: "ghost" }]))).toEqual([
      "no such sensor: ghost",
      "registered sensors: a",
    ]);
  });

  it("refuses when no sensor is registered", () => {
    const { select } = world();

    expect(refusal(() => select("all"))).toEqual([NO_SENSORS]);
    expect(refusal(() => select([{ name: "ghost" }]))).toEqual([NO_SENSORS]);
  });

  it("selects the registered names and refuses the unknown one", () => {
    const { select } = world("a", "b", "c");

    expect(refusal(() => select([{ name: "a" }, { name: "ghost" }]))).toEqual([
      "no such sensor: ghost",
      "registered sensors: a, b, c",
    ]);
  });

  it("puts a sensor named structure in effect and selects it by name", () => {
    const { fakes, select } = world("a", "structure");

    expect(fakes.catalog.sensorsInEffect().map((one) => one.name)).toEqual([
      "a",
      "structure",
    ]);
    expect(
      select([{ name: "structure" }]).selected.map((one) => one.name),
    ).toEqual(["structure"]);
  });

  it("selects nothing when no sense is requested", () => {
    const { select } = world("a");

    expect(select(null).selected).toEqual([]);
  });
});
