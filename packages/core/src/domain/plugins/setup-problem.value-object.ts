import type { Manifest } from "./plugin-manifest.value-object.js";
import {
  PluginProtocol,
  type ProtocolJudgement,
} from "./plugin-protocol.value-object.js";

export type AreaName =
  | "config"
  | "policy"
  | "scanners"
  | "sensors"
  | "describers";

export type ProblemCode =
  | "config-yaml"
  | "config-retired"
  | "config-empty"
  | "config-duplicate-suite"
  | "config-invalid"
  | "policy-invalid"
  | "scan-missing"
  | "scan-stale"
  | "policy-entry"
  | "policy-forbid"
  | "policy-retired"
  | "scanner-missing"
  | "scanner-ambiguous"
  | "scanner-choice"
  | "sensor-gap"
  | "plugin-missing"
  | "plugin-manifest"
  | "plugin-protocol"
  | "plugin-scan-schema"
  | "plugin-tests-report"
  | "plugin-grammar-vocabulary"
  | "plugin-grammar-fields"
  | "plugin-settings"
  | "describer-gap"
  | "unregistered-plugin"
  | "unregistered-program";

export interface SetupFix {
  readonly text: string;
  readonly command: string | null;
}

export type ProblemSeverity = "problem" | "warning";

export interface SetupProblem {
  readonly code: ProblemCode;
  readonly subject: string;
  readonly title: string;
  readonly line: string;
  readonly fix: SetupFix;
  readonly severity: ProblemSeverity;
}

export type RawProblem = Omit<SetupProblem, "title"> & {
  readonly display?: string;
};

export type Found = Omit<RawProblem, "severity">;

export interface Area {
  readonly name: AreaName;
  readonly skipped: string | null;
  readonly problems: SetupProblem[];
}

export class ProblemFix implements SetupFix {
  readonly command: string | null;

  constructor(
    readonly text: string,
    runnable = false,
  ) {
    this.command = runnable ? text : null;
  }
}

export interface ProtocolStanding {
  readonly program: string;
  readonly manifest: Manifest;
  readonly judgement: ProtocolJudgement;
  readonly installLine: string | null;
  readonly current: number;
}

export class ProblemSubject {
  constructor(
    readonly subject: string,
    readonly display?: string,
  ) {}

  problem(
    code: ProblemCode,
    line: string,
    fix: SetupFix,
    severity: ProblemSeverity = "problem",
  ): RawProblem {
    const { subject, display } = this;

    return display === undefined
      ? { code, subject, line, fix, severity }
      : { code, subject, line, fix, severity, display };
  }

  protocolProblems(standing: ProtocolStanding): RawProblem[] {
    if (standing.judgement === "current") {
      return [];
    }

    return [
      this.problem(
        "plugin-protocol",
        ProblemSubject.protocolLine(standing),
        new ProblemFix(standing.installLine ?? standing.manifest.install),
        standing.judgement === "previous" ? "warning" : "problem",
      ),
    ];
  }

  private static protocolLine(standing: ProtocolStanding): string {
    const { program, manifest, judgement, current } = standing;

    return judgement === "unsupported"
      ? `${program} speaks protocol ${manifest.protocol} and recognizer supports ${new PluginProtocol(current).supportedRange()}`
      : `${program} speaks the previous protocol ${manifest.protocol} and recognizer is at ${current}`;
  }
}
