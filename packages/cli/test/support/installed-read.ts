import {
  type InstalledRead,
  InstalledSensors,
  type Manifest,
  type ManifestRead,
  type PluginRegistrations,
  RegisteredPluginSet,
  type RegisteredSensorInput,
  RegisteredSensors,
} from "@recognizer/core";
import { ProgramsAdapter } from "../../src/adapters/plugins/programs-adapter.js";
import { nodeIo } from "../../src/cli.js";
import { documentValidators } from "../../src/manifest-ports.js";
import { exampleManifest } from "./manifest-text.js";

export { exampleManifest };

export function examplePorts(names: readonly string[] = ["crap", "mutation"]) {
  const plugins = names.map((name) => ({
    kind: "sensor" as const,
    name,
    command: [`recognizer-sense-${name}`],
    manifest: [`recognizer-sense-${name}`, "manifest"],
    source: "user" as const,
  }));
  const registrations: PluginRegistrations = {
    entries: () => ({ plugins, shadowed: [], unreadable: [], describer: null }),
    register: () => ({ status: "refused", reason: "read only" }),
    unregister: () => ({ status: "not-registered" }),
  };

  return {
    programs: new ProgramsAdapter(nodeIo(), documentValidators),
    validators: documentValidators,
    registrations,
  };
}

export function readExamples(
  failing: readonly string[] = [],
  names?: readonly string[],
): InstalledRead {
  return new RegisteredPluginSet(
    examplePorts().registrations.entries().plugins,
  ).installedSensors(readCommandOf(failing), names);
}

function readCommandOf(failing: readonly string[]) {
  return (words: readonly string[]): ManifestRead => {
    const name = (words[0] as string).replace("recognizer-sense-", "");

    return failing.includes(name)
      ? { ok: false, reason: `${words[0]} manifest exited 1` }
      : { ok: true, manifest: exampleManifest(name) };
  };
}

export function readRegisteredExamples(
  registered: readonly RegisteredSensorInput[],
  failing: readonly string[] = [],
): InstalledRead {
  return new InstalledSensors(readExamples(failing)).withRegistered(
    new RegisteredSensors(registered).read(readCommandOf(failing)),
  );
}
