import type { ConfigSchema } from "@recognizer/core";
import configSchema from "../../generated/config.schema.json" with {
  type: "json",
};
import validate from "../../generated/config-validator.js";

export function schemaMessages(document: unknown): string[] {
  if (validate(document)) {
    return [];
  }

  return (validate.errors ?? []).map((error) => {
    const extra =
      error.keyword === "additionalProperties"
        ? ` (${String(error.params.additionalProperty)})`
        : "";

    return `config${error.instancePath} ${error.message ?? "is invalid"}${extra}`;
  });
}

export class ConfigSchemaAdapter implements ConfigSchema {
  readonly sensorNames: readonly string[] = Object.keys(
    configSchema.properties.sensors.properties,
  );

  check(document: unknown): string[] | null {
    return validate(document) ? null : schemaMessages(document);
  }
}
