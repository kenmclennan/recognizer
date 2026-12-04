import { RepositoryRoot, SetupSurvey } from "@recognizer/core";

export type SetupMarkWire = "set-up" | "new" | "gone";

export interface SurveyFolderWire {
  path: string;
  files: number;
}

export interface SurveyLanguageWire {
  language: string;
  files: number;
  folders: SurveyFolderWire[];
  mark: SetupMarkWire | null;
}

export interface SurveyCheckWire {
  id: string;
  display: string;
  description: string;
  always_on: boolean;
  enabled: boolean;
  runs_tests: boolean;
  kind?: "sensor" | "describer";
  mark: SetupMarkWire | null;
}

export interface SurveyRunnerWire {
  name: string;
  language: string;
  runner: string;
  directory: string;
  from: string;
  command: string;
  tool: string | null;
  env?: Record<string, string>;
  activate?: string;
  settings?: Record<string, string>;
}

export interface SurveyNoteWire {
  language: string;
  directory: string;
  text: string;
}

export interface SurveyToolWire {
  name: string;
  kind: string;
  installed: boolean;
  why: string;
  needed_by: string[];
  installs: string;
  prepare?: string[][];
  command: string[];
  cwd: string;
  files?: string[];
  undo?: string[];
  undo_note?: string;
}

export interface SurveyFixWire {
  code: string;
  subject: string;
  title: string;
  line: string;
  fix_text: string;
  command: string | null;
}

export interface SurveySuiteWire {
  name: string;
  language: string;
  directory: string;
  command: string;
  env?: Record<string, string>;
  mark: "set-up" | "gone";
}

export interface SurveyPolicyWire {
  present: boolean;
  uncovered: string[];
}

export interface SurveyWire {
  survey_version: 1;
  version: string;
  language_display: Record<string, string>;
  repository: string;
  configured: boolean;
  files: SurveyLanguageWire[] | null;
  checks: SurveyCheckWire[];
  runners: SurveyRunnerWire[];
  notes?: SurveyNoteWire[];
  tools: SurveyToolWire[];
  fixes: SurveyFixWire[];
  suites: SurveySuiteWire[];
  policy: SurveyPolicyWire;
}

export class SurveyWireMapping {
  constructor(private readonly setup: SetupSurvey) {}

  static read(wire: SurveyWire): SurveyWireMapping {
    return new SurveyWireMapping(
      SetupSurvey.of(RepositoryRoot.of(wire.repository), {
        version: wire.version,
        language_display: { ...wire.language_display },
        configured: wire.configured,
        files: wire.files === null ? null : [...wire.files],
        checks: [...wire.checks],
        runners: [...wire.runners],
        notes: [...(wire.notes ?? [])],
        tools: [...wire.tools],
        fixes: [...wire.fixes],
        suites: [...wire.suites],
        policy: { ...wire.policy },
      }),
    );
  }

  survey(): SetupSurvey {
    return this.setup;
  }

  wire(): SurveyWire {
    const setup = this.setup;
    const files = setup.files();

    return {
      survey_version: SetupSurvey.VERSION,
      version: setup.version(),
      language_display: { ...setup.languageDisplay() },
      repository: setup.repository().value,
      configured: setup.configured(),
      files: files === null ? null : [...files],
      checks: [...setup.checks()],
      runners: [...setup.runners()],
      notes: [...setup.notes()],
      tools: [...setup.tools()],
      fixes: [...setup.fixes()],
      suites: [...setup.suites()],
      policy: { ...setup.policy() },
    };
  }
}
