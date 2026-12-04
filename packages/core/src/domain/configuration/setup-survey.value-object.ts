import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export type SetupMark = "set-up" | "new" | "gone";

export interface SurveyFolder {
  readonly path: string;
  readonly files: number;
}

export interface SurveyLanguage {
  readonly language: string;
  readonly files: number;
  readonly folders: SurveyFolder[];
  readonly mark: SetupMark | null;
}

export interface SurveyCheck {
  readonly id: string;
  readonly display: string;
  readonly description: string;
  readonly always_on: boolean;
  readonly enabled: boolean;
  readonly runs_tests: boolean;
  readonly kind?: "sensor" | "describer";
  readonly mark: SetupMark | null;
}

export interface SurveyRunner {
  readonly name: string;
  readonly language: string;
  readonly runner: string;
  readonly directory: string;
  readonly from: string;
  readonly command: string;
  readonly tool: string | null;
  readonly env?: Record<string, string>;
  readonly activate?: string;
  readonly settings?: Record<string, string>;
}

export interface SurveyNote {
  readonly language: string;
  readonly directory: string;
  readonly text: string;
}

export interface SurveyTool {
  readonly name: string;
  readonly kind: string;
  readonly installed: boolean;
  readonly why: string;
  readonly needed_by: string[];
  readonly installs: string;
  readonly prepare?: string[][];
  readonly command: string[];
  readonly cwd: string;
  readonly files?: string[];
  readonly undo?: string[];
  readonly undo_note?: string;
}

export interface SurveyFix {
  readonly code: string;
  readonly subject: string;
  readonly title: string;
  readonly line: string;
  readonly fix_text: string;
  readonly command: string | null;
}

export interface SurveySuite {
  readonly name: string;
  readonly language: string;
  readonly directory: string;
  readonly command: string;
  readonly env?: Record<string, string>;
  readonly mark: "set-up" | "gone";
}

export interface SurveyPolicy {
  readonly present: boolean;
  readonly uncovered: string[];
}

export interface SurveySections {
  readonly version: string;
  readonly language_display: Readonly<Record<string, string>>;
  readonly configured: boolean;
  readonly files: readonly SurveyLanguage[] | null;
  readonly checks: readonly SurveyCheck[];
  readonly runners: readonly SurveyRunner[];
  readonly notes: readonly SurveyNote[];
  readonly tools: readonly SurveyTool[];
  readonly fixes: readonly SurveyFix[];
  readonly suites: readonly SurveySuite[];
  readonly policy: SurveyPolicy;
}

export class SetupSurvey {
  static readonly VERSION = 1;

  private constructor(
    private readonly root: RepositoryRoot,
    private readonly sections: SurveySections,
  ) {}

  static of(root: RepositoryRoot, sections: SurveySections): SetupSurvey {
    return new SetupSurvey(root, sections);
  }

  repository(): RepositoryRoot {
    return this.root;
  }

  isOf(root: RepositoryRoot): boolean {
    return this.root.value === root.value;
  }

  sameRepositoryAs(other: SetupSurvey): boolean {
    return other.isOf(this.root);
  }

  inRepository(relative: string): string {
    return relative === "."
      ? this.root.value
      : `${this.root.value}/${relative}`;
  }

  version(): string {
    return this.sections.version;
  }

  languageDisplay(): Readonly<Record<string, string>> {
    return this.sections.language_display;
  }

  configured(): boolean {
    return this.sections.configured;
  }

  files(): readonly SurveyLanguage[] | null {
    return this.sections.files;
  }

  scanned(): boolean {
    return this.sections.files !== null;
  }

  checks(): readonly SurveyCheck[] {
    return this.sections.checks;
  }

  runsTests(): boolean {
    return this.sections.checks.some((check) => check.runs_tests);
  }

  runners(): readonly SurveyRunner[] {
    return this.sections.runners;
  }

  notes(): readonly SurveyNote[] {
    return this.sections.notes;
  }

  tools(): readonly SurveyTool[] {
    return this.sections.tools;
  }

  fixes(): readonly SurveyFix[] {
    return this.sections.fixes;
  }

  suites(): readonly SurveySuite[] {
    return this.sections.suites;
  }

  policy(): SurveyPolicy {
    return this.sections.policy;
  }
}
