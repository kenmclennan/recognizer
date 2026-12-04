import {
  ConfigInspection,
  type PublishedKeyValues,
} from "../configuration/config-inspection.value-object.js";
import { SensorsSection } from "../configuration/sensors-section.value-object.js";
import { DescriberRef } from "../describing/describer-ref.value-object.js";
import type {
  ConfigRegistration,
  RegisteredPlugins,
} from "./doctor-report.value-object.js";
import { SensorRegistrations } from "./installed-sensors.value-object.js";
import type { PluginSpec } from "./plugin-diagnosis.value-object.js";
import type { RegistryEntries } from "./registration.value-object.js";
import type { ConfigDocumentRead } from "./repository-checks.port.js";
import type { RepositoryTarget } from "./repository-target.value-object.js";
import { SensorCommand } from "./sensor-command.value-object.js";
import { type Found, ProblemFix } from "./setup-problem.value-object.js";

export interface ConfigReading {
  readonly problems: Found[];
  readonly registered: ConfigRegistration;
}

export interface PublishedConfigFacts {
  readonly keys: PublishedKeyValues;
  readonly schema: readonly string[];
}

export class ConfigDiagnosis {
  private static readonly SKIP_CONFIG = "config has problems";

  constructor(
    private readonly read: ConfigDocumentRead,
    private readonly file: string,
    private readonly target: RepositoryTarget,
    private readonly entries: RegistryEntries,
  ) {}

  parsed(): boolean {
    return this.read.kind === "parsed";
  }

  cleaned(): unknown {
    const document = this.read.kind === "parsed" ? this.read.document : null;
    const keysCleaned = ConfigInspection.of(document).withoutRetiredKeys();

    return ConfigInspection.of(keysCleaned).withoutEmptySections();
  }

  reading(published: PublishedConfigFacts): ConfigReading {
    if (this.read.kind === "absent") {
      return { problems: [], registered: this.registeredFrom({}) };
    }

    if (this.read.kind === "unparseable") {
      return {
        problems: [
          {
            code: "config-yaml",
            subject: this.file,
            line: `config is not valid YAML: ${this.read.message}`,
            fix: new ProblemFix(`correct the YAML in ${this.file}`),
          },
        ],
        registered: { skipped: ConfigDiagnosis.SKIP_CONFIG },
      };
    }

    const document = this.read.document;
    const problems: Found[] = [
      ...this.retiredKeyProblems(document, published.keys),
      ...this.sectionProblems(document),
      ...this.unknownSensorProblems(
        ConfigInspection.of(document).withoutRetiredKeysAndEmptiedSections(),
      ),
      ...this.retiredSettingProblems(document, published.keys),
    ];
    const cleaned = this.cleaned();
    const messages = [
      ...published.schema,
      ...(published.schema.length === 0 && this.hasSuites(cleaned)
        ? this.unpublishedMessages(cleaned, published.keys)
        : []),
    ];

    for (const message of messages) {
      problems.push({
        code: "config-invalid",
        subject: this.schemaSubject(message),
        line: message,
        fix: new ProblemFix(
          `correct ${this.schemaSubject(message)} in ${this.file}`,
        ),
      });
    }

    if (messages.length > 0) {
      return {
        problems,
        registered: { skipped: ConfigDiagnosis.SKIP_CONFIG },
      };
    }

    return {
      problems,
      registered: this.registeredFrom(
        (cleaned ?? {}) as Record<string, unknown>,
      ),
    };
  }

  private retiredKeyProblems(
    document: unknown,
    keys: PublishedKeyValues,
  ): Found[] {
    const problems: Found[] = [];
    const inspection = ConfigInspection.of(document);

    for (const retired of inspection.retiredKeys()) {
      const key = retired.path.join(".");
      const migration = retired.tolerated
        ? inspection.toleratedMigration(
            (command) => this.target.command(command),
            keys,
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
          this.target.command(`recognizer config --unset ${key}`),
          true,
        ),
      });
    }

    return problems;
  }

  private sectionProblems(document: unknown): Found[] {
    const problems: Found[] = [];

    for (const empty of ConfigInspection.of(document).emptySections()) {
      const key = empty.path.join(".");
      const removable = empty.path.length === 2 && empty.path[0] === "sensors";

      problems.push({
        code: "config-empty",
        subject: key,
        line: empty.message,
        fix: removable
          ? new ProblemFix(
              this.target.command(`recognizer config --remove-section ${key}`),
              true,
            )
          : new ProblemFix(
              `delete ${key} in ${this.file}, or give it settings`,
            ),
      });
    }

    for (const duplicate of ConfigInspection.of(document).duplicateSuites()) {
      problems.push({
        code: "config-duplicate-suite",
        subject: duplicate.name,
        line: duplicate.message,
        fix: new ProblemFix(
          `rename or remove one of the test suites named ${duplicate.name} in ${this.file}`,
        ),
      });
    }

    return problems;
  }

  private unknownSensorProblems(document: unknown): Found[] {
    const section = SensorsSection.of(document);
    const registered = new Set(
      this.entries.plugins
        .filter((entry) => entry.kind === "sensor")
        .map((entry) => entry.name),
    );

    return section
      .names()
      .filter(
        (name) =>
          section.entry(name).isSettingsMapping() && !registered.has(name),
      )
      .map((name) => ({
        code: "config-invalid" as const,
        subject: `sensors.${name}`,
        line: `config/sensors/${name} names no registered sensor, so its settings are used by nothing`,
        fix: new ProblemFix(
          `register the ${name} sensor with recognizer plugin register, or delete sensors.${name} in ${this.file}`,
        ),
      }));
  }

  private retiredSettingProblems(
    document: unknown,
    keys: PublishedKeyValues,
  ): Found[] {
    return ConfigInspection.of(document)
      .retiredSettings(keys)
      .map((setting) => ({
        code: "config-retired" as const,
        subject: setting.key,
        line: `config/${setting.key.replaceAll(".", "/")} is retired: ${setting.reason}`,
        fix: new ProblemFix(
          this.target.command(`recognizer config --unset ${setting.key}`),
          true,
        ),
      }));
  }

  private unpublishedMessages(
    document: unknown,
    keys: PublishedKeyValues,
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

  private specsOf(document: Record<string, unknown>): PluginSpec[] {
    const specs: PluginSpec[] = new SensorRegistrations(
      this.entries.plugins.filter((entry) => entry.kind === "sensor"),
    )
      .inEffect()
      .map((sensor): PluginSpec => {
        const settings = SensorsSection.of(document)
          .entry(sensor.name)
          .settings();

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
    const describer = this.entries.describer;

    if (describer !== null) {
      specs.push({
        kind: "describer",
        subject: "describer",
        name: describer.name,
        program: describer.command[0] as string,
        command: [...describer.command, ...DescriberRef.RUN_WORDS],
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
