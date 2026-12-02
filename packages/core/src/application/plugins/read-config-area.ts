import {
  ConfigInspection,
  type PublishedValues,
} from "../../domain/configuration/config-inspection.value-object.js";
import { SensorsSection } from "../../domain/configuration/sensors-section.value-object.js";
import {
  commandFix,
  textFix,
  withRepository,
} from "../../domain/plugins/doctor-commands.js";
import type {
  ConfigRegistration,
  Found,
  PluginSpec,
  RegisteredPlugins,
} from "../../domain/plugins/doctor-report.js";
import { SensorRunCommand } from "../../domain/plugins/sensor-run-command.value-object.js";
import { DESCRIBER_RUN_WORDS } from "../describing/read-describer.js";
import { sensorsInEffect } from "./installed-sensors.js";
import type { PluginRegistrations } from "./ports/plugin-registrations.js";
import type { RepositoryChecks } from "./ports/repository-checks.js";

export interface ConfigReading {
  problems: Found[];
  registered: ConfigRegistration;
}

const SKIP_CONFIG = "config has problems";

function schemaSubject(message: string): string {
  const path = /^config(\S*)/.exec(message)?.[1] ?? "";

  return path === "" ? "config" : path.slice(1).replaceAll("/", ".");
}

function hasSuites(document: unknown): boolean {
  const tests = (document as { tests?: unknown } | null)?.tests;

  return Array.isArray(tests) && tests.length > 0;
}

function stringMap(value: unknown): Record<string, string> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      )
    : {};
}

function settingsIn(
  document: Record<string, unknown>,
  name: string,
): Record<string, unknown> {
  const sensors = document.sensors;
  const entry =
    typeof sensors === "object" && sensors !== null && !Array.isArray(sensors)
      ? (sensors as Record<string, unknown>)[name]
      : undefined;

  if (
    typeof entry !== "object" ||
    entry === null ||
    Array.isArray(entry) ||
    "command" in entry
  ) {
    return {};
  }

  const { manifest: _manifest, ...settings } = entry as Record<string, unknown>;

  return settings;
}

function specsOf(
  registrations: PluginRegistrations,
  document: Record<string, unknown>,
): PluginSpec[] {
  const specs: PluginSpec[] = sensorsInEffect({ registrations }).map(
    (sensor): PluginSpec => {
      const settings = settingsIn(document, sensor.name);

      return {
        kind: "sensor",
        subject: sensor.name,
        name: sensor.name,
        program: sensor.manifest[0] as string,
        command: SensorRunCommand.of(sensor.command, settings).words(),
        manifest: sensor.manifest,
        settings,
        installLine: null,
      };
    },
  );
  const describer = registrations.entries().describer;

  if (describer !== null) {
    specs.push({
      kind: "describer",
      subject: "describer",
      name: describer.name,
      program: describer.command[0] as string,
      command: [...describer.command, ...DESCRIBER_RUN_WORDS],
      manifest: describer.manifest,
      settings: null,
      installLine: null,
    });
  }

  return specs;
}

function registeredFrom(
  registrations: PluginRegistrations,
  record: Record<string, unknown>,
): RegisteredPlugins {
  const specs = specsOf(registrations, record);

  return {
    specs,
    named: stringMap(record.scanners),
    install: {},
    sensors: specs
      .filter((one) => one.kind === "sensor")
      .map((one) => one.name),
    describer: specs.some((one) => one.kind === "describer"),
  };
}

export function readConfigArea(
  repository: RepositoryChecks,
  registrations: PluginRegistrations,
  root: string,
  named: boolean,
): ConfigReading {
  const target = { repository: root, named };
  const file = repository.configDisplayName;
  const read = repository.configDocument(root);

  if (read.kind === "absent") {
    return { problems: [], registered: registeredFrom(registrations, {}) };
  }

  if (read.kind === "unparseable") {
    return {
      problems: [
        {
          code: "config-yaml",
          subject: file,
          line: `config is not valid YAML: ${read.message}`,
          fix: textFix(`correct the YAML in ${file}`),
        },
      ],
      registered: {
        skipped: SKIP_CONFIG,
      },
    };
  }

  const document = read.document;
  const inspection = ConfigInspection.of(document);
  const problems: Found[] = [];

  for (const retired of inspection.retiredKeys()) {
    const key = retired.path.join(".");
    const migration = retired.tolerated
      ? inspection.toleratedMigration(
          (command) => withRepository(target, command),
          repository.publishedKeys(root),
        )
      : null;

    if (migration !== null) {
      problems.push({
        code: "config-retired",
        subject: key,
        line: migration.line,
        fix: commandFix(migration.command),
      });

      continue;
    }

    problems.push({
      code: "config-retired",
      subject: key,
      line: retired.message,
      fix: commandFix(
        withRepository(target, `recognizer config --unset ${key}`),
      ),
    });
  }

  for (const retired of SensorsSection.of(document).retiredSensors()) {
    const key = retired.path.join(".");

    problems.push({
      code: "config-retired",
      subject: key,
      line: retired.message,
      fix: textFix(`delete ${key} in ${file} after moving its settings`),
    });
  }

  for (const empty of inspection.emptySections()) {
    const key = empty.path.join(".");
    const removable = empty.path.length === 2 && empty.path[0] === "sensors";

    problems.push({
      code: "config-empty",
      subject: key,
      line: empty.message,
      fix: removable
        ? commandFix(
            withRepository(target, `recognizer config --remove-section ${key}`),
          )
        : textFix(`delete ${key} in ${file}, or give it settings`),
    });
  }

  for (const duplicate of inspection.duplicateSuites()) {
    problems.push({
      code: "config-duplicate-suite",
      subject: duplicate.name,
      line: duplicate.message,
      fix: textFix(
        `rename or remove one of the test suites named ${duplicate.name} in ${file}`,
      ),
    });
  }

  for (const setting of inspection.retiredSettings(
    repository.publishedKeys(root),
  )) {
    problems.push({
      code: "config-retired",
      subject: setting.key,
      line: `config/${setting.key.replaceAll(".", "/")} is retired: ${setting.reason}`,
      fix: commandFix(
        withRepository(target, `recognizer config --unset ${setting.key}`),
      ),
    });
  }

  const sensorsCleaned = SensorsSection.of(document).withoutRetiredSensors();
  const keysCleaned = ConfigInspection.of(sensorsCleaned).withoutRetiredKeys();
  const cleaned = ConfigInspection.of(keysCleaned).withoutEmptySections();
  const schema = repository.configSchemaMessages(cleaned);
  const messages = [
    ...schema,
    ...(schema.length === 0 && hasSuites(cleaned)
      ? unpublishedMessages(cleaned, repository.publishedKeys(root))
      : []),
  ];

  for (const message of messages) {
    problems.push({
      code: "config-invalid",
      subject: schemaSubject(message),
      line: message,
      fix: textFix(`correct ${schemaSubject(message)} in ${file}`),
    });
  }

  if (messages.length > 0) {
    return { problems, registered: { skipped: SKIP_CONFIG } };
  }

  const record = (cleaned ?? {}) as Record<string, unknown>;

  return { problems, registered: registeredFrom(registrations, record) };
}

function unpublishedMessages(
  document: unknown,
  keys: PublishedValues,
): string[] {
  const inspection = ConfigInspection.of(document);

  return [
    ...inspection.unpublishedValues(keys),
    ...inspection.unpublishedSuiteKeys(keys),
  ];
}
