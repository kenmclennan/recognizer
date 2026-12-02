export const SURVEY_VERSION = 1;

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

export interface Survey {
  readonly survey_version: 1;
  readonly version: string;
  readonly language_display: Record<string, string>;
  readonly repository: string;
  readonly configured: boolean;
  readonly files: SurveyLanguage[] | null;
  readonly checks: SurveyCheck[];
  readonly runners: SurveyRunner[];
  readonly notes?: SurveyNote[];
  readonly tools: SurveyTool[];
  readonly fixes: SurveyFix[];
  readonly suites: SurveySuite[];
  readonly policy: SurveyPolicy;
}
