import { relative } from "node:path";
import {
  type Analysis,
  type ConfigDocument,
  checkSensors,
  type FindingsRepository,
  type ManifestRead,
  type PluginLimits,
  type PolicyRule,
  type Repository,
  type Say,
  type SensorReport,
  type Sensors,
  type SpawnCall,
  type Spawned,
  type StructureSettings,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import type { Config } from "../../config-parse.js";
import { manifestPorts } from "../../manifest-ports.js";
import { type createPluginLimits, runPlugin } from "../../plugin-run.js";
import { warnPolicyProblems } from "../../policy-problems.js";
import { resolveStructureSettings } from "../../structure-sensor.js";
import { policyFile } from "../filesystem/config-files.js";
import { readSensorFindings } from "../filesystem/findings-translator.js";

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

  readinessReports(
    root: string,
    sensors: { name: string; command: string[]; manifest?: string[] }[],
    limits: PluginLimits,
  ): SensorReport[] {
    return checkSensors(
      manifestPorts(this.io),
      root,
      sensors,
      {},
      (limits as unknown as Limits).readCommandOf,
    );
  }

  analysisPlan(config: ConfigDocument | null): StructureSettings | "off" {
    return resolveStructureSettings(config as unknown as Config | null);
  }

  reportPolicyProblems(
    root: string,
    repository: Repository,
    rules: readonly PolicyRule[] | null,
    say: Say,
    file?: string,
  ): void {
    warnPolicyProblems(
      (text) => say("stderr", text),
      file ?? relative(root, policyFile(root)),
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
      call.root,
      call.command,
      commit,
      call.output,
      "findings",
      (document, anyCommit) => {
        readSensorFindings(document, anyCommit ? { name } : { name, commit });
      },
      name,
      call.onEvent,
      call.env,
      call.reporting,
      call.manifest,
      () => {
        this.findings.promote(call.root, call.scope, name, commit);
      },
    );
  }
}
