import { InvalidRequest } from "../../../domain/invalid-request.js";
import { joinPath } from "../../../domain/path.js";
import {
  DoctorDiagnosis,
  type DoctorFacts,
  type DoctorReport,
} from "../../../domain/plugins/doctor-report.value-object.js";
import {
  InstalledSensors,
  RegisteredSensors,
} from "../../../domain/plugins/installed-sensors.value-object.js";
import { Plugin } from "../../../domain/plugins/plugin.entity.js";
import type {
  PluginFact,
  PluginSpec,
} from "../../../domain/plugins/plugin-diagnosis.value-object.js";
import {
  MANIFEST_TIMEOUT_MS,
  type ManifestRead,
} from "../../../domain/plugins/plugin-manifest.value-object.js";
import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import { PluginProgram } from "../../../domain/plugins/plugin-program.value-object.js";
import { PluginProtocol } from "../../../domain/plugins/plugin-protocol.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ManifestReaderService } from "../../services/manifest-reader.service.js";
import { ConfigAreaService } from "../services/config-area.service.js";
import { DescriberCheckService } from "../services/describer-check.service.js";
import { PluginDiscoveryService } from "../services/plugin-discovery.service.js";
import { PolicyAreaService } from "../services/policy-area.service.js";
import { SensorChecksService } from "../services/sensor-checks.service.js";
import type { DiagnoseSetup } from "./diagnose-setup.port.js";

export type DiagnoseSetupPorts = Pick<
  PluginPorts,
  "programs" | "validators" | "repository" | "registrations"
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

    const scanners = new PluginDiscoveryService(this.ports).discover([
      "scanner",
    ]).plugins;
    const languages = repository.languages(root, scanners);
    const config = new ConfigAreaService(this.ports).read(root, named);
    const facts: DoctorFacts = {
      repository: root.value,
      configProblems: config.problems,
      registered: config.registered,
      policyProblems: new PolicyAreaService(repository).read(
        root,
        named,
        languages,
      ),
      languages,
      scanners,
      plugins: (specs) => {
        const suites = repository.suites(root);

        return specs.map((spec) => this.pluginFact(root, spec, suites));
      },
      unregisteredPrograms: this.unregisteredPrograms(),
      protocol: this.ports.validators.facts,
    };

    return new DoctorDiagnosis(facts).report();
  }

  private filled(words: readonly string[], root: RepositoryRoot): string[] {
    return words.map((word) => word.split("{repository}").join(root.value));
  }

  private manifestOf(root: RepositoryRoot, spec: PluginSpec): ManifestProbe {
    const words = this.filled(spec.manifest ?? [], root);
    const [program, ...rest] = words as [string, ...string[]];
    const run = this.ports.programs.run(program, rest, {
      timeoutMs: MANIFEST_TIMEOUT_MS,
    });

    if (!run.started) {
      return { status: "missing" };
    }

    const read = Plugin.interpret(words.join(" "), run, this.ports.validators);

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
            : new DescriberCheckService((program, args, cwd) =>
                this.ports.programs.run(program, args, { cwd }),
              ).gaps(root, this.filled(spec.command, root)),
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
    const report =
      new SensorChecksService(this.ports).check(
        root,
        [
          {
            name: spec.subject,
            command: installed.withSuiteSettings(spec.command, suites, (text) =>
              this.ports.validators.parse(text),
            ),
            manifest: spec.manifest,
          },
        ],
        {},
        () => read,
      )[0] ?? null;

    return report !== null ? report.gaps.map((gap) => gap.line) : [];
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

    for (const entry of this.ports.programs.listOnPath(
      PluginProgram.prefixes(),
    )) {
      const program = PluginProgram.named(entry.name);

      if (program === null || registered.has(entry.name)) {
        continue;
      }

      const path = joinPath(entry.directory, entry.name);
      const read = new ManifestReaderService(this.ports).read(path);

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
