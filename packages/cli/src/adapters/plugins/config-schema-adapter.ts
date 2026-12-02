import type { ConfigSchema } from "@recognizer/core";
import type { ErrorObject } from "ajv";
import configSchema from "../../generated/config.schema.json" with {
  type: "json",
};
import validate from "../../generated/config-validator.js";

const SHAPE_KEYWORDS = new Set(["type", "const", "enum"]);

function branchIndex(choice: ErrorObject, error: ErrorObject): string | null {
  const prefix = `${choice.schemaPath}/`;

  if (error === choice || !error.schemaPath.startsWith(prefix)) {
    return null;
  }

  return error.schemaPath.slice(prefix.length).split("/")[0] ?? null;
}

function missesShape(choice: ErrorObject, errors: ErrorObject[]): boolean {
  return errors.some(
    (error) =>
      SHAPE_KEYWORDS.has(error.keyword) &&
      error.instancePath === choice.instancePath,
  );
}

function collapsedChoices(errors: ErrorObject[]): ErrorObject[] {
  let kept = [...errors];
  const choices = errors
    .filter(
      (error) =>
        error.keyword === "oneOf" && error.params.passingSchemas == null,
    )
    .sort((a, b) => a.schemaPath.length - b.schemaPath.length);

  for (const choice of choices) {
    if (!kept.includes(choice)) {
      continue;
    }

    const branches = new Map<string, ErrorObject[]>();

    for (const error of kept) {
      const index = branchIndex(choice, error);

      if (index !== null) {
        branches.set(index, [...(branches.get(index) ?? []), error]);
      }
    }

    const intended = [...branches.entries()].filter(
      ([, branch]) => !missesShape(choice, branch),
    );

    if (intended.length !== 1) {
      continue;
    }

    const [intendedIndex] = intended[0] ?? [];

    kept = kept.filter((error) => {
      if (error === choice) {
        return false;
      }

      const index = branchIndex(choice, error);

      return index === null || index === intendedIndex;
    });
  }

  return kept;
}

export function schemaMessages(document: unknown): string[] {
  if (validate(document)) {
    return [];
  }

  return collapsedChoices(validate.errors ?? []).map((error) => {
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
