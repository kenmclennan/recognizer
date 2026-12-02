import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import { RunnerNames } from "./runner-names.value-object.js";
import { RunnerPlaceholders } from "./runner-placeholders.value-object.js";
import type {
  SurveyNote,
  SurveyRunner,
  SurveyTool,
} from "./setup-survey.value-object.js";
import { SurveyAnswerRules } from "./survey-answer-rules.specification.js";

export const ANSWER_PLACEHOLDERS = ["up", "slug"] as const;

export interface SurveyRequest {
  readonly root: string;
  readonly files: string[];
  readonly suites: { language: string; directory: string }[];
}

export interface AnsweredRunner {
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

export interface AnsweredTool {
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

export interface SurveyAnswer {
  readonly runners: AnsweredRunner[];
  readonly tools: AnsweredTool[];
  readonly notes: SurveyNote[];
}

export type PluginAnswer =
  | {
      plugin: string;
      order: number;
      language: string;
      answer: SurveyAnswer;
    }
  | {
      plugin: string;
      order: number;
      language: string;
      failure: string;
    };

export interface AssembledAnswers {
  readonly runners: SurveyRunner[];
  readonly tools: SurveyTool[];
  readonly notes: SurveyNote[];
}

export class SurveyAnswers {
  private constructor(private readonly answers: readonly PluginAnswer[]) {}

  static of(answers: readonly PluginAnswer[]): SurveyAnswers {
    return new SurveyAnswers(answers);
  }

  ordered(): PluginAnswer[] {
    return [...this.answers].sort(
      (a, b) =>
        a.order - b.order ||
        (a.plugin < b.plugin ? -1 : a.plugin > b.plugin ? 1 : 0),
    );
  }

  assembled(
    root: RepositoryRoot,
    taken: ReadonlySet<string> = new Set(),
    keys: PublishedValues | null = null,
  ): AssembledAnswers {
    const names = RunnerNames.of(root, taken);
    const rules = new SurveyAnswerRules(keys);
    const assembled: AssembledAnswers = { runners: [], tools: [], notes: [] };

    for (const one of this.ordered()) {
      if ("failure" in one) {
        assembled.notes.push(this.failureNote(one, one.failure));

        continue;
      }

      const refusal = rules.refusalOf(one.answer);

      if (refusal !== null) {
        assembled.notes.push(this.failureNote(one, refusal));

        continue;
      }

      const byFrom = new Map<string, SurveyRunner>();

      for (const runner of one.answer.runners) {
        const name = names.next(runner.directory);
        const placeholders = RunnerPlaceholders.of(runner.directory, name);
        const fill = (text: string) => placeholders.fill(text);

        const named: SurveyRunner = {
          name,
          language: runner.language,
          runner: runner.runner,
          directory: runner.directory,
          from: runner.from,
          command: fill(runner.command),
          tool: runner.tool,
          ...(runner.env === undefined ? {} : { env: runner.env }),
          ...(runner.activate === undefined
            ? {}
            : { activate: fill(runner.activate) }),
          ...(runner.settings === undefined
            ? {}
            : {
                settings: Object.fromEntries(
                  Object.entries(runner.settings).map(([key, value]) => [
                    key,
                    fill(value),
                  ]),
                ),
              }),
        };

        byFrom.set(runner.from, named);
        assembled.runners.push(named);
      }

      for (const tool of one.answer.tools) {
        const owner = byFrom.get(tool.needed_by[0] as string) as SurveyRunner;
        const placeholders = RunnerPlaceholders.of(owner.directory, owner.name);
        const fill = (text: string) => placeholders.fill(text);

        assembled.tools.push({
          ...tool,
          needed_by: tool.needed_by.map(
            (from) => (byFrom.get(from) as SurveyRunner).name,
          ),
          installs: fill(tool.installs),
          command: tool.command.map(fill),
          ...(tool.prepare === undefined
            ? {}
            : { prepare: tool.prepare.map((argv) => argv.map(fill)) }),
        });
      }

      assembled.notes.push(...one.answer.notes);
    }

    return assembled;
  }

  private failureNote(one: PluginAnswer, reason: string): SurveyNote {
    return {
      language: one.language,
      directory: ".",
      text: `${one.plugin} did not answer the setup survey: ${reason}`,
    };
  }
}

export type PublishedValues = readonly {
  key: string;
  values?: string[];
  retired?: string;
}[];
