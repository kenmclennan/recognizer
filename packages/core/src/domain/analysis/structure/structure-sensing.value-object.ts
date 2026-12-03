import { ViolationId } from "../../history/violation-id.value-object.js";
import { principleOf } from "../../principles.js";
import type { Repository } from "../../repository.js";
import { MeasuredFiles } from "../../sensing/measured-files.value-object.js";
import type { SensorFindings } from "../../sensing/sensor-findings.value-object.js";
import type { PluginName } from "../../shared/plugin-name.value-object.js";
import {
  STRUCTURE_SENSOR_VERSION,
  type StructureSettings,
} from "../../structure-settings.js";
import { Finding } from "../finding.entity.js";
import type { LanguageBehaviour } from "../language-behaviour.value-object.js";
import { PolicyCheck } from "../policy-check.value-object.js";
import type { PolicyRule } from "../policy-rule.value-object.js";
import { UnknownLanguageFiles } from "../unknown-language-files.value-object.js";
import type { Warning } from "../warning.entity.js";
import {
  FolderMeasures,
  type FolderMetrics,
} from "./folder-measures.value-object.js";
import { LongFunctionFindings } from "./long-function-findings.value-object.js";
import {
  ModuleMeasures,
  type ModuleMetrics,
} from "./module-measures.value-object.js";
import { OrphanFindings } from "./orphan-findings.value-object.js";
import { PrivateImportFindings } from "./private-import-findings.value-object.js";
import { UnusedExportFindings } from "./unused-export-findings.value-object.js";
import { ViolationPrinciple } from "./violation-principle.value-object.js";

export interface MeasuredWarnings {
  readonly duplication: Warning[] | null;
  readonly complexity: Warning[] | null;
}

export interface StructureContext {
  readonly sensor: PluginName;
  readonly commit: string;
  readonly modified: boolean;
}

export interface StructureResult {
  readonly document: SensorFindings;
  readonly metrics: ModuleMetrics[];
  readonly folder_metrics: FolderMetrics[];
}

export class StructureSensing {
  constructor(
    private readonly repository: Repository,
    private readonly policy: readonly PolicyRule[] | null,
    private readonly settings: StructureSettings,
    private readonly behaviour: LanguageBehaviour,
  ) {}

  sense(
    context: StructureContext,
    measured: MeasuredWarnings = { duplication: null, complexity: null },
  ): StructureResult {
    const { repository, settings } = this;
    const seen = new Set<string>();
    const findings = this.violations().filter((finding) =>
      this.firstSeen(seen, finding.id),
    );
    const warnings = this.warnings().filter((warning) =>
      this.firstSeen(seen, warning.id),
    );
    const unknownFiles = UnknownLanguageFiles.in(
      repository,
      this.behaviour,
    ).files();

    return {
      document: {
        sensor: {
          name: context.sensor.value,
          version: STRUCTURE_SENSOR_VERSION,
        },
        commit: context.commit,
        modified: context.modified,
        settings: {
          entry_points: [...settings.entry_points],
          entry_annotations: [...settings.entry_annotations],
          warnings: {
            cycle: settings.warnings.cycle,
            orphan: settings.warnings.orphan,
            unused_exports: settings.warnings.unused_exports,
            private_imports: settings.warnings.private_imports,
            long_function: settings.warnings.long_function,
            complexity: settings.warnings.complexity,
          },
          long_function_limit: settings.long_function_limit,
          ...(measured.complexity !== null
            ? { complexity_limit: settings.complexity_limit }
            : {}),
          ...(measured.duplication !== null && settings.duplication !== false
            ? { duplication: { ...settings.duplication } }
            : {}),
        },
        findings: [
          ...findings,
          ...warnings.map((warning) => warning.toFinding()),
          ...(measured.duplication ?? []).map((warning) => warning.toFinding()),
          ...(measured.complexity ?? []).map((warning) => warning.toFinding()),
        ],
        inputs: new MeasuredFiles(repository, null).inputs(),
        ...(unknownFiles === null ? {} : { unknownFiles }),
      },
      metrics: new ModuleMeasures(repository, this.policy).metrics(),
      folder_metrics: new FolderMeasures(repository, this.policy).rows(),
    };
  }

  private firstSeen(seen: Set<string>, id: string): boolean {
    if (seen.has(id)) {
      return false;
    }

    seen.add(id);

    return true;
  }

  private violations(): Finding[] {
    const { repository, policy } = this;

    if (policy === null) {
      return [];
    }

    return new PolicyCheck(repository, policy).violations().map((violation) =>
      Finding.stored({
        id: ViolationId.ofViolation(violation).value,
        kind: "rule-violation",
        severity: "violation",
        ...principleOf(new ViolationPrinciple([violation.rule]).name()),
        summary: violation.text(),
        files: [violation.file],
        dependencies: violation.dependencies.map((one) => ({
          from: violation.file,
          to: one.to,
          kind: one.kind,
          lines: one.lines,
          rules: [violation.rule],
        })),
      }),
    );
  }

  private warnings(): Warning[] {
    const { repository, policy, settings, behaviour } = this;

    return [
      ...(settings.warnings.cycle
        ? new PolicyCheck(repository, policy ?? []).cycleWarnings()
        : []),
      ...(settings.warnings.orphan
        ? new OrphanFindings(repository, policy, behaviour).warnings(
            settings.entry_points,
            settings.entry_annotations,
          )
        : []),
      ...(settings.warnings.unused_exports
        ? new UnusedExportFindings(repository, policy, behaviour).warnings(
            settings.entry_points,
          )
        : []),
      ...(settings.warnings.private_imports
        ? new PrivateImportFindings(repository, policy, behaviour).warnings()
        : []),
      ...(settings.warnings.long_function
        ? new LongFunctionFindings(repository, policy, behaviour).warnings(
            settings.long_function_limit,
          )
        : []),
    ];
  }
}
