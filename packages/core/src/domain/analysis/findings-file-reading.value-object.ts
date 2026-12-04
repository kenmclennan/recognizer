import type { Measured } from "../run/scan-plan.value-object.js";
import type { SensorFindings } from "../sensing/recorded-run.value-object.js";
import type { Staleness } from "../sensing/staleness.value-object.js";
import { CommitId } from "../shared/commit-id.value-object.js";
import { PluginName } from "../shared/plugin-name.value-object.js";
import type { Finding } from "./finding.entity.js";
import type { StoredFindings } from "./findings.repository.js";
import { SensorResult } from "./sensor-result.value-object.js";

export type ReadOutcome =
  | {
      name: string;
      status: "read";
      document: SensorFindings;
      hidden: Finding[];
      valid: boolean;
      reported?: true;
    }
  | { name: string; status: "invalid"; reason: string }
  | { name: string; status: "not-measured"; reason: string }
  | { name: string; status: "unregistered" };

export interface FindingsScope {
  readonly skip: readonly string[];
  readonly allowed: readonly string[] | null;
}

export class FindingsFileReading {
  constructor(
    private readonly builtInSensor: PluginName,
    private readonly freshnessOf: (measured: Measured) => Staleness,
    private readonly scope: FindingsScope = { skip: [], allowed: null },
  ) {}

  outcomes(stored: readonly StoredFindings[]): ReadOutcome[] {
    const { skip } = this.scope;

    return stored
      .filter(({ name }) => !skip.includes(name))
      .map((entry) => this.outcomeOf(entry));
  }

  notice(outcome: ReadOutcome): string | null {
    if (outcome.status === "unregistered") {
      return `ignored unregistered ${outcome.name}\n`;
    }

    if (outcome.status === "invalid") {
      return `invalid ${outcome.name}: ${outcome.reason}\n`;
    }

    if (outcome.status === "not-measured") {
      return null;
    }

    if (!outcome.valid) {
      return outcome.reported
        ? `stale ${outcome.name} (reported at ${this.shortCommit(outcome.document)})\n`
        : `stale ${outcome.name}\n`;
    }

    return outcome.hidden.length > 0
      ? `out of date ${outcome.name}: ${outcome.hidden.length} findings\n`
      : null;
  }

  private outcomeOf(entry: StoredFindings): ReadOutcome {
    const { name } = entry;
    const { allowed } = this.scope;
    const outside = allowed !== null && !allowed.includes(name);

    if (entry.status === "invalid") {
      return outside
        ? { name, status: "unregistered" }
        : { name, status: "invalid", reason: entry.reason };
    }

    const { document } = entry;

    if (
      outside &&
      (this.isBuiltInSensor(name) || document.reportedAt === undefined)
    ) {
      return { name, status: "unregistered" };
    }

    const reported = outside ? { reported: true as const } : {};
    const freshness = this.freshnessOf(document);
    const unknown = freshness.notMeasured(document);

    if (unknown !== null) {
      return { name, status: "not-measured", reason: unknown };
    }

    const { shown, hidden } = SensorResult.of(document).split(freshness);

    return {
      name,
      status: "read",
      document: { ...document, findings: shown },
      hidden,
      valid: freshness.valid(document),
      ...reported,
    };
  }

  private isBuiltInSensor(name: string): boolean {
    return PluginName.parse(name)?.equals(this.builtInSensor) === true;
  }

  private shortCommit(document: SensorFindings): string {
    const id = CommitId.parse(document.commit);

    return id === null ? document.commit.slice(0, 7) : id.short();
  }
}
