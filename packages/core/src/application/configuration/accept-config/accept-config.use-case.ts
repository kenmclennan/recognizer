import {
  Config,
  type ConfigSections,
  SensorSettings,
} from "../../../domain/configuration/config.value-object.js";
import { ConfigInspection } from "../../../domain/configuration/config-inspection.value-object.js";
import {
  type ConfigRead,
  ConfigReads,
} from "../../../domain/configuration/config-read.value-object.js";
import type { ConfigSchema } from "../../../domain/configuration/config-schema.port.js";
import type { JsonText } from "../../../domain/configuration/json-text.port.js";
import { SensorsSection } from "../../../domain/configuration/sensors-section.value-object.js";
import { InvalidEntity } from "../../../domain/invalid-entity.js";
import {
  ExpandedConfig,
  SensorShortForms,
} from "../../../domain/plugins/sensor-short-forms.value-object.js";
import type {
  AcceptConfig,
  ConfigAcceptance,
  ConfigOptions,
} from "./accept-config.port.js";

export class AcceptConfigUseCase implements AcceptConfig {
  constructor(
    private readonly ports: { configSchema: ConfigSchema; json: JsonText },
  ) {}

  private static isPlainObject(
    value: unknown,
  ): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private static firstMessage(found: { message: string }[]): string[] {
    const [first] = found;

    return first === undefined ? [] : [first.message];
  }

  static unTolerated(document: unknown) {
    return ConfigInspection.of(document)
      .retiredKeys()
      .filter(({ tolerated }) => tolerated !== true);
  }

  private static firstRefusal(document: unknown): string[] {
    for (const refusal of REFUSALS) {
      const messages = AcceptConfigUseCase.firstMessage(refusal(document));

      if (messages.length > 0) {
        return messages;
      }
    }

    return [];
  }

  private static withShortFormsExpanded(
    document: unknown,
    schemaSensors: readonly string[],
  ): unknown {
    if (
      !AcceptConfigUseCase.isPlainObject(document) ||
      !AcceptConfigUseCase.isPlainObject(document.sensors)
    ) {
      return document;
    }

    const open = Object.fromEntries(
      Object.entries(document.sensors).filter(
        ([name]) => !schemaSensors.includes(name),
      ),
    );

    return {
      ...document,
      sensors: {
        ...document.sensors,
        ...new SensorShortForms(open).expanded(),
      },
    };
  }

  private unreadableSettings(document: unknown): string[] {
    if (
      !AcceptConfigUseCase.isPlainObject(document) ||
      !AcceptConfigUseCase.isPlainObject(document.sensors)
    ) {
      return [];
    }

    for (const name of Object.keys(document.sensors)) {
      try {
        SensorSettings.of(
          document as { sensors: Readonly<Record<string, unknown>> },
          name,
        ).values(this.ports.json);
      } catch (error) {
        if (error instanceof InvalidEntity) {
          return [error.message];
        }

        throw error;
      }
    }

    return [];
  }

  execute(
    document: unknown,
    read: ConfigRead,
    options: ConfigOptions = {},
  ): ConfigAcceptance {
    const scope = ConfigReads.of(read);

    if (!scope.readsAnyConfig()) {
      return { status: "accepted", config: Config.empty() };
    }

    let current = scope.projected(document);

    if (options.skipRetired === true) {
      const moved = SensorsSection.of(
        ConfigInspection.of(current).withoutRetiredKeysAndEmptiedSections(),
      ).withMovedDuplication();

      if (moved.messages.length > 0) {
        return { status: "refused", messages: moved.messages };
      }

      current = moved.document;
    }

    current = ConfigInspection.of(current).withoutToleratedKeys();

    const refused = AcceptConfigUseCase.firstRefusal(current);

    if (refused.length > 0) {
      return { status: "refused", messages: refused };
    }

    current = AcceptConfigUseCase.withShortFormsExpanded(
      current,
      this.ports.configSchema.sensorNames,
    );

    const schemaMessages = this.ports.configSchema.check(current);

    if (schemaMessages !== null) {
      return {
        status: "refused",
        messages:
          schemaMessages.length > 0 ? schemaMessages : ["config is invalid"],
      };
    }

    const duplicate = AcceptConfigUseCase.firstMessage(
      ConfigInspection.of(current).duplicateSuites(),
    );

    if (duplicate.length > 0) {
      return { status: "refused", messages: duplicate };
    }

    const unreadable = this.unreadableSettings(current);

    if (unreadable.length > 0) {
      return { status: "refused", messages: unreadable };
    }

    return {
      status: "accepted",
      config: Config.of(new ExpandedConfig(current).value() as ConfigSections),
    };
  }
}

const REFUSALS: ((document: unknown) => { message: string }[])[] = [
  (document) =>
    AcceptConfigUseCase.unTolerated(document).filter(
      ({ path }) => path[0] === "overlays",
    ),
  (document) => SensorsSection.of(document).retiredSensors(),
  (document) => ConfigInspection.of(document).emptySections(),
  (document) =>
    AcceptConfigUseCase.unTolerated(document).filter(
      ({ path }) => path[0] !== "overlays",
    ),
];
