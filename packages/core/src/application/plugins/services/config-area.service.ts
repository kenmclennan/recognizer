import {
  ConfigInspection,
  type PublishedValues,
} from "../../../domain/configuration/config-inspection.value-object.js";
import { SensorsSection } from "../../../domain/configuration/sensors-section.value-object.js";
import { DESCRIBER_RUN_WORDS } from "../../../domain/describing/describer-run-words.value-object.js";
import type {
  ConfigRegistration,
  RegisteredPlugins,
} from "../../../domain/plugins/doctor-report.value-object.js";
import { SensorRegistrations } from "../../../domain/plugins/installed-sensors.value-object.js";
import type { PluginSpec } from "../../../domain/plugins/plugin-diagnosis.value-object.js";
import type { PluginRegistrations } from "../../../domain/plugins/plugin-registrations.port.js";
import type { RepositoryChecks } from "../../../domain/plugins/repository-checks.port.js";
import { RepositoryTarget } from "../../../domain/plugins/repository-target.value-object.js";
import { SensorCommand } from "../../../domain/plugins/sensor-command.value-object.js";
import {
  type Found,
  ProblemFix,
} from "../../../domain/plugins/setup-problem.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ConfigReading {
  readonly problems: Found[];
  readonly registered: ConfigRegistration;
}

export interface ConfigAreaPorts {
  readonly repository: RepositoryChecks;
  readonly registrations: PluginRegistrations;
}

export class ConfigAreaService {
  private static readonly SKIP_CONFIG = "config has problems";

  constructor(private readonly ports: ConfigAreaPorts) {}

  read(root: RepositoryRoot, named: boolean): ConfigReading {
    const { repository } = this.ports;
    const target = new RepositoryTarget(root.value, named);
    const file = repository.configDisplayName;
    const read = repository.configDocument(root);

    if (read.kind === "absent") {
      return { problems: [], registered: this.registeredFrom({}) };
    }

    if (read.kind === "unparseable") {
      return {
        problems: [
          {
            code: "config-yaml",
            subject: file,
            line: `config is not valid YAML: ${read.message}`,
            fix: new ProblemFix(`correct the YAML in ${file}`),
          },
        ],
        registered: {
          skipped: ConfigAreaService.SKIP_CONFIG,
        },
      };
    }

    const document = read.document;
    const problems: Found[] = [
      ...this.retiredKeyProblems(document, target, root),
      ...this.sectionProblems(document, target, file),
    ];

    for (const setting of ConfigInspection.of(document).retiredSettings(
      repository.publishedKeys(root),
    )) {
      problems.push({
        code: "config-retired",
        subject: setting.key,
        line: `config/${setting.key.replaceAll(".", "/")} is retired: ${setting.reason}`,
        fix: new ProblemFix(
          target.command(`recognizer config --unset ${setting.key}`),
          true,
        ),
      });
    }

    const sensorsCleaned = SensorsSection.of(document).withoutRetiredSensors();
    const keysCleaned =
      ConfigInspection.of(sensorsCleaned).withoutRetiredKeys();
    const cleaned = ConfigInspection.of(keysCleaned).withoutEmptySections();
    const schema = repository.configSchemaMessages(cleaned);
    const messages = [
      ...schema,
      ...(schema.length === 0 && this.hasSuites(cleaned)
        ? this.unpublishedMessages(cleaned, repository.publishedKeys(root))
        : []),
    ];

    for (const message of messages) {
      problems.push({
        code: "config-invalid",
        subject: this.schemaSubject(message),
        line: message,
        fix: new ProblemFix(
          `correct ${this.schemaSubject(message)} in ${file}`,
        ),
      });
    }

    if (messages.length > 0) {
      return {
        problems,
        registered: { skipped: ConfigAreaService.SKIP_CONFIG },
      };
    }

    const record = (cleaned ?? {}) as Record<string, unknown>;

    return { problems, registered: this.registeredFrom(record) };
  }

  private retiredKeyProblems(
    document: unknown,
    target: RepositoryTarget,
    root: RepositoryRoot,
  ): Found[] {
    const problems: Found[] = [];

    const inspection = ConfigInspection.of(document);

    for (const retired of inspection.retiredKeys()) {
      const key = retired.path.join(".");
      const migration = retired.tolerated
        ? inspection.toleratedMigration(
            (command) => target.command(command),
            this.ports.repository.publishedKeys(root),
          )
        : null;

      if (migration !== null) {
        problems.push({
          code: "config-retired",
          subject: key,
          line: migration.line,
          fix: new ProblemFix(migration.command, true),
        });

        continue;
      }

      problems.push({
        code: "config-retired",
        subject: key,
        line: retired.message,
        fix: new ProblemFix(
          target.command(`recognizer config --unset ${key}`),
          true,
        ),
      });
    }

    return problems;
  }

  private sectionProblems(
    document: unknown,
    target: RepositoryTarget,
    file: string,
  ): Found[] {
    const problems: Found[] = [];

    for (const retired of SensorsSection.of(document).retiredSensors()) {
      const key = retired.path.join(".");

      problems.push({
        code: "config-retired",
        subject: key,
        line: retired.message,
        fix: new ProblemFix(
          `delete ${key} in ${file} after moving its settings`,
        ),
      });
    }

    for (const empty of ConfigInspection.of(document).emptySections()) {
      const key = empty.path.join(".");
      const removable = empty.path.length === 2 && empty.path[0] === "sensors";

      problems.push({
        code: "config-empty",
        subject: key,
        line: empty.message,
        fix: removable
          ? new ProblemFix(
              target.command(`recognizer config --remove-section ${key}`),
              true,
            )
          : new ProblemFix(`delete ${key} in ${file}, or give it settings`),
      });
    }

    for (const duplicate of ConfigInspection.of(document).duplicateSuites()) {
      problems.push({
        code: "config-duplicate-suite",
        subject: duplicate.name,
        line: duplicate.message,
        fix: new ProblemFix(
          `rename or remove one of the test suites named ${duplicate.name} in ${file}`,
        ),
      });
    }

    return problems;
  }

  private unpublishedMessages(
    document: unknown,
    keys: PublishedValues,
  ): string[] {
    return [
      ...ConfigInspection.of(document).unpublishedValues(keys),
      ...ConfigInspection.of(document).unpublishedSuiteKeys(keys),
    ];
  }

  private schemaSubject(message: string): string {
    const path = /^config(\S*)/.exec(message)?.[1] ?? "";

    return path === "" ? "config" : path.slice(1).replaceAll("/", ".");
  }

  private hasSuites(document: unknown): boolean {
    const tests = (document as { tests?: unknown } | null)?.tests;

    return Array.isArray(tests) && tests.length > 0;
  }

  private stringMap(value: unknown): Record<string, string> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).filter(
            (entry): entry is [string, string] => typeof entry[1] === "string",
          ),
        )
      : {};
  }

  private settingsIn(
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

    const { manifest: _manifest, ...settings } = entry as Record<
      string,
      unknown
    >;

    return settings;
  }

  private specsOf(document: Record<string, unknown>): PluginSpec[] {
    const { registrations } = this.ports;
    const specs: PluginSpec[] = SensorRegistrations.of(registrations)
      .inEffect()
      .map((sensor): PluginSpec => {
        const settings = this.settingsIn(document, sensor.name);

        return {
          kind: "sensor",
          subject: sensor.name,
          name: sensor.name,
          program: sensor.manifest[0] as string,
          command: SensorCommand.running(sensor.command, settings).list(),
          manifest: sensor.manifest,
          settings,
          installLine: null,
        };
      });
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

  private registeredFrom(record: Record<string, unknown>): RegisteredPlugins {
    const specs = this.specsOf(record);

    return {
      specs,
      named: this.stringMap(record.scanners),
      install: {},
      sensors: specs
        .filter((one) => one.kind === "sensor")
        .map((one) => one.name),
      describer: specs.some((one) => one.kind === "describer"),
    };
  }
}
