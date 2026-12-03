import { relative } from "node:path";
import {
  type Analysis,
  type ConfigDocument,
  DocumentCommit,
  type FindingsRepository,
  type ManifestRead,
  type ParsedDocument,
  type PluginLimits,
  PluginName,
  type PolicyRule,
  type ProgramRun,
  type ProgramRunOptions,
  type Repository,
  type RepositoryRoot,
  type Say,
  type Sensors,
  type SpawnCall,
  type Spawned,
  type StructureSettings,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import type { Config } from "../../config-parse.js";
import { documentValidators, manifestPorts } from "../../manifest-ports.js";
import { type createPluginLimits, runPlugin } from "../../plugin-run.js";
import { warnPolicyProblems } from "../../policy-problems.js";
import { resolveStructureSettings } from "../../structure-sensor.js";
import { policyFile } from "../filesystem/config-files.js";

type Limits = ReturnType<typeof createPluginLimits>;

export class SensorsAdapter implements Sensors, Analysis {
  readonly name = "structure";

  constructor(
    private readonly io: Io,
    private readonly findings: FindingsRepository,
  ) {}

  probe(
    program: string,
    args: string[],
  ): { started: boolean; status: number | null } {
    const { started, status } = this.io.run(program, args);

    return { started, status };
  }

  runCheck(words: readonly string[], options: ProgramRunOptions): ProgramRun {
    return manifestPorts(this.io).programs.check(words, options);
  }

  parseCheck(text: string): ParsedDocument {
    return documentValidators.parse(text);
  }

  analysisPlan(config: ConfigDocument | null): StructureSettings | "off" {
    return resolveStructureSettings(config?.values ?? null);
  }

  reportPolicyProblems(
    at: RepositoryRoot,
    repository: Repository,
    rules: readonly PolicyRule[] | null,
    say: Say,
    file?: string,
  ): void {
    warnPolicyProblems(
      (text) => say("stderr", text),
      file ?? relative(at.value, policyFile(at.value)),
      repository,
      rules,
    );
  }

  readManifest(limits: PluginLimits, command: string[]): ManifestRead {
    return (limits as unknown as Limits).readCommandOf(command);
  }

  spawn(call: SpawnCall): Promise<Spawned> {
    const { name, commit } = call;

    return runPlugin(
      this.io,
      call.limits as unknown as Limits,
      call.root.value,
      [...call.command],
      commit,
      call.output,
      () =>
        this.findings.conclude(
          call.root,
          call.scope,
          PluginName.of(name),
          DocumentCommit.of(commit),
        ),
      name,
      call.onEvent,
      call.reporting,
      () => {
        this.findings.promote(
          call.root,
          call.scope,
          PluginName.of(name),
          DocumentCommit.of(commit),
        );
      },
      call.env,
      call.manifest === null ? null : [...call.manifest],
    );
  }
}
