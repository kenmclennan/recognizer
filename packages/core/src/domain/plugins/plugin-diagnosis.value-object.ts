import { DeclaredSettings } from "./declared-settings.value-object.js";
import type { Manifest, PluginFacts } from "./plugin-manifest.value-object.js";
import type { ProtocolJudgement } from "./plugin-protocol.value-object.js";
import { NO_RUN_LINE } from "./sensor-command.value-object.js";
import {
  ProblemFix,
  ProblemSubject,
  type RawProblem,
  type SetupFix,
} from "./setup-problem.value-object.js";

export interface PluginSpec {
  readonly kind: "sensor" | "describer";
  readonly subject: string;
  readonly name: string;
  readonly program: string;
  readonly command: string[];
  readonly settings: Record<string, unknown> | null;
  readonly installLine: string | null;
  readonly manifest?: string[];
}

export type PluginState =
  | { readonly status: "missing" }
  | { readonly status: "unreadable"; readonly reason: string }
  | {
      readonly status: "read";
      readonly manifest: Manifest;
      readonly judgement: ProtocolJudgement;
      readonly gaps: string[] | null;
    };

export interface PluginFact extends PluginSpec {
  readonly state: PluginState;
}

export class PluginDiagnosis {
  constructor(
    private readonly fact: PluginFact,
    private readonly facts: PluginFacts,
  ) {}

  problems(): RawProblem[] {
    const { state, subject, program } = this.fact;
    const owner = new ProblemSubject(subject);

    if (state.status === "missing") {
      return [
        owner.problem(
          "plugin-missing",
          `${program} is not installed: it is not on PATH`,
          this.missingFix(),
        ),
      ];
    }

    if (state.status === "unreadable") {
      return [
        owner.problem(
          "plugin-manifest",
          state.reason,
          new ProblemFix(`run recognizer plugin check ${program}`),
        ),
      ];
    }

    const shown = new ProblemSubject(subject, state.manifest.display);
    const found = shown.protocolProblems({
      program,
      manifest: state.manifest,
      judgement: state.judgement,
      installLine: this.fact.installLine,
      current: this.facts.protocol,
    });

    if (state.judgement === "unsupported") {
      return found;
    }

    const gaps = (state.gaps ?? []).map((line) =>
      shown.problem(
        this.fact.kind === "sensor" ? "sensor-gap" : "describer-gap",
        line,
        this.gapFix(line),
      ),
    );

    if (gaps.length > 0) {
      return [...found, ...gaps];
    }

    const settings =
      this.fact.settings === null
        ? []
        : new DeclaredSettings(state.manifest.settings).problems(
            subject,
            this.fact.settings,
          );

    return [...found, ...settings];
  }

  private gapFix(line: string): SetupFix {
    if (this.fact.kind === "sensor") {
      return new ProblemFix(`recognizer help sensors ${this.fact.name}`, true);
    }

    return line === NO_RUN_LINE
      ? new ProblemFix(
          "register a describer whose command takes the run word, with recognizer plugin register <program|path>",
        )
      : new ProblemFix(`run ${this.fact.program} check`);
  }

  private missingFix(): SetupFix {
    return new ProblemFix(
      this.fact.installLine ??
        `install ${this.fact.program}, or remove its registration with recognizer plugin unregister ${this.fact.name}`,
    );
  }
}
