import type { FindingsRepository } from "../../../domain/analysis/findings.repository.js";
import type { SensorsInEffect } from "../../../domain/analysis/sensors-in-effect.port.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import { MeasuredFiles } from "../../../domain/sensing/measured-files.value-object.js";
import type { SensorFindings } from "../../../domain/sensing/sensor-findings.value-object.js";
import type { Clock } from "../../../domain/shared/clock.port.js";
import type { Git } from "../../../domain/shared/git.port.js";
import { PluginName } from "../../../domain/shared/plugin-name.value-object.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  ReportFindings,
  ReportOutcome,
  ReportRequest,
} from "./report-findings.port.js";

export interface ReportFindingsPorts {
  catalog: SensorsInEffect;
  findings: Pick<FindingsRepository, "documentOfReport" | "save">;
  git: Pick<Git, "commit" | "dirty">;
  clock: Pick<Clock, "now">;
  builtInSensor: PluginName;
}

export class ReportFindingsUseCase implements ReportFindings {
  constructor(private readonly ports: ReportFindingsPorts) {}

  report(request: ReportRequest): ReportOutcome {
    const root = RepositoryRoot.of(request.root);
    const name = this.requireName(request.as);
    const commit = this.ports.git.commit(root);

    if (commit === null) {
      throw new InvalidRequest([
        "a report is stamped with the commit it was made at, and this folder has none",
      ]);
    }

    const read = request.findingsDocument();

    if (!read.ok) {
      return { ok: false, message: read.message };
    }

    const parsed = read.document;

    const source =
      typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    const { findings } = source;
    const repository = request.repository();
    let document: SensorFindings;

    try {
      document = this.ports.findings.documentOfReport({
        name: name.value,
        version: this.ownVersion(parsed),
        commit,
        modified: this.ports.git.dirty(root),
        reportedAt: this.ports.clock.now(),
        findings,
        inputs: new MeasuredFiles(repository, null).inputs(),
      });
    } catch (error) {
      return { ok: false, message: (error as Error).message };
    }

    this.ports.findings.save(root, document);

    return { ok: true, name: name.value, commit, document };
  }

  private requireName(as: string | undefined): PluginName {
    if (as === undefined) {
      throw new InvalidRequest(["report needs --as <name>"]);
    }

    const name = PluginName.parse(as);

    if (name === null) {
      throw new InvalidRequest([
        `--as ${as} is not a sensor name: lowercase letters, digits, - and _, at most 64`,
      ]);
    }

    const taken = this.ports.catalog
      .sensorsInEffect()
      .map((sensor) => sensor.name);

    if (name.equals(this.ports.builtInSensor) || taken.includes(name.value)) {
      throw new InvalidRequest([
        `--as ${as} is a sensor the scan runs; a report needs a name of its own`,
      ]);
    }

    return name;
  }

  private ownVersion(document: unknown): string {
    const sensor = (document as { sensor?: { version?: unknown } } | null)
      ?.sensor;

    return typeof sensor?.version === "string" && sensor.version !== ""
      ? sensor.version
      : "reported";
  }
}
