import type { InstalledPlugin } from "./installed-plugin.entity.js";
import {
  PluginDiagnosis,
  type PluginFact,
  type PluginSpec,
} from "./plugin-diagnosis.value-object.js";
import type {
  PluginFacts,
  PluginKind,
} from "./plugin-manifest.value-object.js";
import {
  type DisplayName,
  ProblemTitle,
} from "./problem-title.value-object.js";
import { ScannerDiagnosis } from "./scanner-diagnosis.value-object.js";
import {
  type Area,
  type AreaName,
  type Found,
  ProblemFix,
  type ProblemSeverity,
  type SetupProblem,
} from "./setup-problem.value-object.js";

export interface DoctorReport {
  readonly repository: string;
  readonly ok: boolean;
  readonly problems: number;
  readonly warnings: number;
  readonly areas: Area[];
}

export interface RegisteredPlugins {
  readonly specs: PluginSpec[];
  readonly named: Record<string, string>;
  readonly install: Record<string, string>;
  readonly sensors: string[];
  readonly describer: boolean;
}

export type ConfigRegistration =
  | RegisteredPlugins
  | { readonly skipped: string };

export interface UnregisteredProgram {
  readonly kind: PluginKind;
  readonly program: string;
  readonly path: string;
  readonly installLine: string | null;
}

export interface DoctorFacts {
  readonly repository: string;
  readonly configProblems: Found[];
  readonly registered: ConfigRegistration;
  readonly policyProblems: Found[];
  readonly languages: string[];
  readonly scanners: InstalledPlugin[];
  plugins(specs: PluginSpec[]): PluginFact[];
  readonly unregisteredPrograms: UnregisteredProgram[];
  readonly protocol: PluginFacts;
}

class LanguageDisplay {
  private readonly names = new Map<string, string>();

  constructor(scanners: readonly InstalledPlugin[]) {
    for (const scanner of scanners) {
      for (const language of scanner.manifest.languages ?? []) {
        const { name, display } = language as {
          readonly name: string;
          readonly display?: string;
        };

        if (display !== undefined && !this.names.has(name)) {
          this.names.set(name, display);
        }
      }
    }
  }

  titled(problems: readonly Found[]): SetupProblem[] {
    const display: DisplayName = (id) => this.names.get(id) ?? id;

    return problems.map(({ display: shown, ...one }) => ({
      severity: "problem" as const,
      ...one,
      title: new ProblemTitle(one.code).text(shown ?? one.subject, display),
    }));
  }
}

export class DoctorDiagnosis {
  private static readonly NONE: RegisteredPlugins = {
    specs: [],
    named: {},
    install: {},
    sensors: [],
    describer: false,
  };

  private readonly display: LanguageDisplay;

  constructor(private readonly facts: DoctorFacts) {
    this.display = new LanguageDisplay(facts.scanners);
  }

  report(): DoctorReport {
    const facts = this.facts;
    const known =
      "skipped" in facts.registered ? DoctorDiagnosis.NONE : facts.registered;
    const areas: Area[] = [
      {
        name: "config",
        skipped: null,
        problems: this.display.titled(facts.configProblems),
      },
      {
        name: "policy",
        skipped: null,
        problems: this.display.titled(facts.policyProblems),
      },
      {
        name: "scanners",
        skipped: null,
        problems: [
          ...this.display.titled(
            new ScannerDiagnosis(
              facts.scanners,
              known,
              facts.protocol,
            ).problems(facts.languages),
          ),
          ...this.unregisteredProgramProblems("scanners"),
        ],
      },
      this.pluginArea("sensor"),
      this.pluginArea("describer"),
    ];
    const count = (severity: ProblemSeverity) =>
      areas.reduce(
        (sum, area) =>
          sum + area.problems.filter((one) => one.severity === severity).length,
        0,
      );
    const problems = count("problem");

    return {
      repository: facts.repository,
      ok: problems === 0,
      problems,
      warnings: count("warning"),
      areas,
    };
  }

  private pluginArea(kind: PluginSpec["kind"]): Area {
    const registered = this.facts.registered;
    const name = kind === "sensor" ? "sensors" : "describers";
    const unregistered = this.unregisteredProgramProblems(name);

    if ("skipped" in registered) {
      return { name, skipped: registered.skipped, problems: unregistered };
    }

    const specs = registered.specs.filter((spec) => spec.kind === kind);
    const found =
      specs.length === 0
        ? []
        : this.facts
            .plugins(specs)
            .flatMap((fact) =>
              new PluginDiagnosis(fact, this.facts.protocol).problems(),
            );

    return {
      name,
      skipped: null,
      problems: [...this.display.titled(found), ...unregistered],
    };
  }

  private unregisteredProgramProblems(area: AreaName): SetupProblem[] {
    const kind = {
      scanners: "scanner",
      sensors: "sensor",
      describers: "describer",
    }[area as "scanners" | "sensors" | "describers"];

    return this.facts.unregisteredPrograms
      .filter((one) => one.kind === kind)
      .map((one) => ({
        code: "unregistered-program" as const,
        subject: one.program,
        title: new ProblemTitle("unregistered-program").text(one.program),
        line: `${one.path} is installed on PATH but is not registered, so recognizer does not use it`,
        fix: new ProblemFix(
          one.installLine ??
            `run recognizer plugin register ${one.path}, or reinstall it so its formula registers it`,
        ),
        severity: "warning" as const,
      }));
  }
}
