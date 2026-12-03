import { DescriberCheck } from "../../../domain/describing/describer-check.value-object.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import { joinPath } from "../../../domain/path.js";
import { ConfigDiagnosis } from "../../../domain/plugins/config-diagnosis.value-object.js";
import {
  DoctorDiagnosis,
  type DoctorFacts,
  type DoctorReport,
} from "../../../domain/plugins/doctor-report.value-object.js";
import {
  InstalledSensors,
  RegisteredSensors,
} from "../../../domain/plugins/installed-sensors.value-object.js";
import { ManifestReply } from "../../../domain/plugins/manifest-reply.value-object.js";
import type {
  PluginFact,
  PluginSpec,
} from "../../../domain/plugins/plugin-diagnosis.value-object.js";
import type { ManifestRead } from "../../../domain/plugins/plugin-manifest.value-object.js";
import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import { PluginProgram } from "../../../domain/plugins/plugin-program.value-object.js";
import { PluginProtocol } from "../../../domain/plugins/plugin-protocol.value-object.js";
import { PolicyDiagnosis } from "../../../domain/plugins/policy-diagnosis.value-object.js";
import { RegisteredPluginSet } from "../../../domain/plugins/registered-plugin-set.value-object.js";
import { RepositoryTarget } from "../../../domain/plugins/repository-target.value-object.js";
import { Sensor } from "../../../domain/plugins/sensor.entity.js";
import { CachedScans } from "../../../domain/scanning/cached-scans.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { DiagnoseSetup } from "./diagnose-setup.port.js";

export type DiagnoseSetupPorts = Pick<
  PluginPorts,
  | "programs"
  | "commands"
  | "manifests"
  | "located"
  | "validators"
  | "repository"
  | "registrations"
>;

type ManifestProbe =
  | { readonly status: "missing" }
  | { readonly status: "unreadable"; readonly reason: string }
  | { readonly status: "read"; readonly read: ManifestRead & { ok: true } };

export class DiagnoseSetupUseCase implements DiagnoseSetup {
  constructor(private readonly ports: DiagnoseSetupPorts) {}

  diagnose(root: RepositoryRoot, named: boolean): DoctorReport {
    const { repository } = this.ports;

    if (!repository.isDirectory(root)) {
      throw new InvalidRequest([
        `repository is not a directory: ${root.value}`,
      ]);
    }

    const target = new RepositoryTarget(root.value, named);
    const scanners = new RegisteredPluginSet(
      this.ports.registrations.entries().plugins,
    ).discover(
      (words) => this.ports.manifests.readCommand(words),
      this.ports.validators.facts,
      ["scanner"],
    ).plugins;
    const languages = repository.languages(root, scanners);
    const config = this.configReading(root, target);
    const policy = new PolicyDiagnosis(
      repository.policyFacts(root),
      repository.policyDisplayName,
      target,
      languages,
    );
    const facts: DoctorFacts = {
      repository: root.value,
      configProblems: config.problems,
      registered: config.registered,
      policyProblems: policy.problems(
        policy.comparesWithScan()
          ? CachedScans.read(root, languages, repository).stateAt(
              root,
              repository,
              repository,
            )
          : null,
      ),
      languages,
      scanners,
      plugins: (specs) => {
        const read = repository.suites(root);
        const suites = read.kind === "read" ? read.suites : undefined;

        return specs.map((spec) => this.pluginFact(root, spec, suites));
      },
      unregisteredPrograms: this.unregisteredPrograms(),
      protocol: this.ports.validators.facts,
    };

    return new DoctorDiagnosis(facts).report();
  }

  private configReading(root: RepositoryRoot, target: RepositoryTarget) {
    const { repository } = this.ports;
    const config = new ConfigDiagnosis(
      repository.configDocument(root),
      repository.configDisplayName,
      target,
      this.ports.registrations.entries(),
    );

    if (!config.parsed()) {
      return config.reading({ keys: [], schema: [] });
    }

    const keys = repository.publishedKeys(root);

    return config.reading({
      keys,
      schema: repository.configSchemaMessages(config.cleaned()),
    });
  }

  private filled(words: readonly string[], root: RepositoryRoot): string[] {
    return words.map((word) => word.split("{repository}").join(root.value));
  }

  private manifestOf(root: RepositoryRoot, spec: PluginSpec): ManifestProbe {
    const words = this.filled(spec.manifest ?? [], root);
    const run = this.ports.commands.manifest(words);

    if (!run.started) {
      return { status: "missing" };
    }

    const read = new ManifestReply(words.join(" "), run).read(
      this.ports.validators,
    );

    return read.ok
      ? { status: "read", read }
      : { status: "unreadable", reason: read.reason };
  }

  private pluginFact(
    root: RepositoryRoot,
    spec: PluginSpec,
    suites: readonly unknown[] | undefined,
  ): PluginFact {
    const probe = this.manifestOf(root, spec);

    if (probe.status === "missing") {
      return { ...spec, state: { status: "missing" } };
    }

    if (probe.status === "unreadable") {
      return { ...spec, state: { status: "unreadable", reason: probe.reason } };
    }

    const { read } = probe;
    const { manifest } = read;
    const judgement = new PluginProtocol(
      this.ports.validators.facts.protocol,
    ).judge(manifest.protocol);
    const wantsCheck = manifest.check && judgement !== "unsupported";

    return {
      ...spec,
      state: {
        status: "read",
        manifest,
        judgement,
        gaps: !wantsCheck
          ? null
          : spec.kind === "sensor"
            ? this.sensorGaps(root, spec, suites, read)
            : new DescriberCheck(this.filled(spec.command, root)).gaps(
                (program, args, cwd) =>
                  this.ports.commands.check([program, ...args], {
                    cwd: cwd.value,
                  }),
                root,
              ),
      },
    };
  }

  private sensorGaps(
    root: RepositoryRoot,
    spec: PluginSpec,
    suites: readonly unknown[] | undefined,
    read: ManifestRead,
  ): string[] {
    const installed = new InstalledSensors(
      new InstalledSensors().withRegistered(
        new RegisteredSensors([
          {
            name: spec.subject,
            command: spec.command,
            manifest: spec.manifest,
          },
        ]).read(() => read),
      ),
    );
    const report = new Sensor({
      name: spec.subject,
      command: installed.withSuiteSettings(spec.command, suites, (text) =>
        this.ports.validators.parse(text),
      ),
      manifest: spec.manifest,
    }).report(
      root,
      {},
      () => read,
      (words, runOptions) => this.ports.commands.check(words, runOptions),
      (text) => this.ports.validators.parse(text),
    );

    return report.gaps.map((gap) => gap.line);
  }

  private unregisteredPrograms(): DoctorFacts["unregisteredPrograms"] {
    const registered = new Set(
      this.ports.registrations
        .entries()
        .plugins.map((entry) =>
          new PluginProgram(entry.kind, entry.name).text(),
        ),
    );
    const found: DoctorFacts["unregisteredPrograms"] = [];

    for (const entry of this.ports.located.onPath(PluginProgram.prefixes())) {
      const program = PluginProgram.named(entry.name);

      if (program === null || registered.has(entry.name)) {
        continue;
      }

      const path = joinPath(entry.directory, entry.name);
      const read = this.ports.manifests.readProgram([path]);

      found.push({
        kind: program.kind,
        program: entry.name,
        path,
        installLine: read.ok ? read.manifest.install : null,
      });
    }

    return found;
  }
}
