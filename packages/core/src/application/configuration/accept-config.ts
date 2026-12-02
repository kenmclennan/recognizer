import type { Config } from "../../domain/configuration/config.js";
import {
  type ConfigRead,
  projectedConfig,
  readsAnyConfig,
} from "../../domain/configuration/config-read.js";
import { expandShortForms } from "../plugins/installed-sensors.js";
import { expandedConfigOf } from "../plugins/registered-sensors.js";
import {
  duplicateSuites,
  duplicationFaultsIn,
  emptySections,
  retiredKeysIn,
  retiredSensorsIn,
  withMovedDuplicationSensor,
  withoutRetiredKeysAndEmptiedSections,
  withoutToleratedKeys,
} from "./inspect-config-document.js";
import type { ConfigSchema } from "./ports/config-schema.js";

export interface ConfigOptions {
  skipRetired?: boolean;
}

export type ConfigAcceptance =
  | { status: "accepted"; config: Config }
  | { status: "refused"; messages: string[] };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function firstMessage(found: { message: string }[]): string[] {
  const [first] = found;

  return first === undefined ? [] : [first.message];
}

function unTolerated(document: unknown) {
  return retiredKeysIn(document).filter(({ tolerated }) => tolerated !== true);
}

const REFUSALS: ((document: unknown) => { message: string }[])[] = [
  (document) =>
    unTolerated(document).filter(({ path }) => path[0] === "overlays"),
  retiredSensorsIn,
  duplicationFaultsIn,
  emptySections,
  (document) =>
    unTolerated(document).filter(({ path }) => path[0] !== "overlays"),
];

function firstRefusal(document: unknown): string[] {
  for (const refusal of REFUSALS) {
    const messages = firstMessage(refusal(document));

    if (messages.length > 0) {
      return messages;
    }
  }

  return [];
}

function withShortFormsExpanded(
  document: unknown,
  schemaSensors: readonly string[],
): unknown {
  if (!isPlainObject(document) || !isPlainObject(document.sensors)) {
    return document;
  }

  const open = Object.fromEntries(
    Object.entries(document.sensors).filter(
      ([name]) => !schemaSensors.includes(name),
    ),
  );

  return {
    ...document,
    sensors: { ...document.sensors, ...expandShortForms(open) },
  };
}

export function acceptConfig(
  ports: { configSchema: ConfigSchema },
  document: unknown,
  read: ConfigRead,
  options: ConfigOptions = {},
): ConfigAcceptance {
  if (!readsAnyConfig(read)) {
    return { status: "accepted", config: {} };
  }

  let current = projectedConfig(document, read);

  if (options.skipRetired === true) {
    const moved = withMovedDuplicationSensor(
      withoutRetiredKeysAndEmptiedSections(current),
    );

    if (moved.messages.length > 0) {
      return { status: "refused", messages: moved.messages };
    }

    current = moved.document;
  }

  current = withoutToleratedKeys(current);

  const refused = firstRefusal(current);

  if (refused.length > 0) {
    return { status: "refused", messages: refused };
  }

  current = withShortFormsExpanded(current, ports.configSchema.sensorNames);

  const schemaMessages = ports.configSchema.check(current);

  if (schemaMessages !== null) {
    return {
      status: "refused",
      messages:
        schemaMessages.length > 0 ? schemaMessages : ["config is invalid"],
    };
  }

  const duplicate = firstMessage(duplicateSuites(current));

  if (duplicate.length > 0) {
    return { status: "refused", messages: duplicate };
  }

  return { status: "accepted", config: expandedConfigOf(current) as Config };
}
