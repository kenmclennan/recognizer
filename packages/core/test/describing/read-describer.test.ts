import { describe, expect, it } from "vitest";
import {
  InvalidRequest,
  LocatedDescriber,
  ManifestReaderService,
  NONE_REGISTERED,
  type PluginPorts,
  ReadDescriberUseCase,
  Registration,
  RegistrationFileName,
} from "../../src/index.js";
import { createFakes, pluginPortsOf } from "../fakes/container.js";
import { AT, DescribingWorld } from "./describing-world.js";

function registryWorld() {
  const fakes = createFakes();

  function register(
    name: string,
    modified: number,
    manifest: Record<string, unknown> | null = { prompt_version: `pv-${name}` },
  ): void {
    const command = [`/registered/${name}`];

    if (manifest !== null) {
      fakes.programs.install("/registered", name, (args) =>
        args[0] === "manifest"
          ? {
              stdout: JSON.stringify({
                kind: "describer",
                name,
                display: name,
                protocol: fakes.documentValidators.facts.protocol,
                install: `brew install ${name}`,
                settings: [],
                ...manifest,
              }),
            }
          : {},
      );
    }

    fakes.pluginRegistrations.place(
      "user",
      new RegistrationFileName("describer", name).text(),
      new Registration({
        kind: "describer",
        name,
        command,
        manifest: [...command, "manifest"],
      }).serialized(),
      modified,
    );
  }

  return { fakes, register, ports: () => pluginPortsOf(fakes) };
}

function locatedIn(ports: PluginPorts): LocatedDescriber {
  const registered = ports.registrations.entries().describer;

  return LocatedDescriber.of(
    registered?.command ?? null,
    registered === null
      ? null
      : new ManifestReaderService(ports).readCommand(registered.manifest),
  );
}

describe("ReadDescriberUseCase", () => {
  it("gives the command and version of a registered describer", () => {
    const world = new DescribingWorld();

    expect(new ReadDescriberUseCase(world.describer).read(AT)).toMatchObject({
      command: ["quill", "run", "{module}"],
      version: "v1",
    });
  });

  it("refuses when none is registered", () => {
    const world = new DescribingWorld();

    world.describer.registered = false;

    expect(() => new ReadDescriberUseCase(world.describer).read(AT)).toThrow(
      InvalidRequest,
    );
    expect(() => new ReadDescriberUseCase(world.describer).read(AT)).toThrow(
      NONE_REGISTERED,
    );
  });
});

describe("LocatedDescriber.of", () => {
  it("uses the registered describer with its manifest prompt version", () => {
    const { register, ports } = registryWorld();

    register("quill", 1);

    expect(locatedIn(ports())).toMatchObject({
      describer: {
        command: [
          "/registered/quill",
          "run",
          "--model",
          "{model}",
          "{request}",
        ],
        version: "pv-quill",
      },
      install: "brew install quill",
    });
  });

  it("finds none registered when the registry holds no describer", () => {
    const { ports } = registryWorld();

    expect(locatedIn(ports())).toEqual(new LocatedDescriber(null));
  });

  it("reports the manifest reason when the describer manifest cannot be read", () => {
    const { register, ports } = registryWorld();

    register("quill", 1, null);

    const found = locatedIn(ports());

    expect(found.describer).toBeNull();
    expect(found.unreadable).toBeDefined();
  });

  it("reports an unreadable describer with no prompt version", () => {
    const { register, ports } = registryWorld();

    register("quill", 1, { prompt_version: undefined });

    const found = locatedIn(ports());

    expect(found.describer).toBeNull();
    expect(found.unreadable).toBe(
      "/registered/quill manifest has no prompt_version",
    );
  });

  it("takes the describer registered later when two are registered", () => {
    const { register, ports } = registryWorld();

    register("first", 1);
    register("second", 2);

    expect(locatedIn(ports()).describer).toMatchObject({
      command: ["/registered/second", "run", "--model", "{model}", "{request}"],
      version: "pv-second",
    });
  });
});

describe("ReadDescriberUseCase", () => {
  it("refuses with the manifest reason when the describer manifest cannot be read", () => {
    const world = new DescribingWorld();

    world.describer.unreadableReason = "quill manifest could not be started";

    expect(() => new ReadDescriberUseCase(world.describer).read(AT)).toThrow(
      "quill manifest could not be started",
    );
  });
});
