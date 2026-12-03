import { DESCRIBER_RUN_WORDS } from "../../domain/describing/describer-run-words.value-object.js";
import { InvalidRequest } from "../../domain/invalid-request.js";
import type { PluginRegistrations } from "../../domain/plugins/plugin-registrations.port.js";
import { NO_DESCRIBER_REGISTERED } from "../../domain/plugins/requested-sensors.value-object.js";
import {
  type ManifestReaderPorts,
  ManifestReaderService,
} from "../services/manifest-reader.service.js";
import type { DescribingPorts } from "./internal/describing-ports.js";

export interface RegistryReadPorts extends ManifestReaderPorts {
  readonly registrations: PluginRegistrations;
}

export interface DescriberInEffect {
  command: readonly string[];
  version: string;
}

export type DescriberLookup =
  | { command: string[]; version: string; install: string }
  | { unreadable: string };

export function describerInEffect(
  ports: RegistryReadPorts,
): DescriberLookup | null {
  const registered = ports.registrations.entries().describer;

  if (registered === null) {
    return null;
  }

  const manifest = new ManifestReaderService(ports).readCommand(
    registered.manifest,
  );

  if (!manifest.ok) {
    return { unreadable: manifest.reason };
  }

  if (manifest.manifest.prompt_version === undefined) {
    return {
      unreadable: `${registered.command.join(" ")} manifest has no prompt_version`,
    };
  }

  return {
    command: [...registered.command, ...DESCRIBER_RUN_WORDS],
    version: manifest.manifest.prompt_version,
    install: manifest.manifest.install,
  };
}

export function readDescriber(
  ports: DescribingPorts,
  root: string,
): DescriberInEffect {
  const located = ports.describer.locate(root);

  if (located.unreadable !== undefined) {
    throw new InvalidRequest([located.unreadable]);
  }

  if (located.describer === null) {
    throw new InvalidRequest([NO_DESCRIBER_REGISTERED]);
  }

  return {
    command: located.describer.command,
    version: located.describer.version,
  };
}
