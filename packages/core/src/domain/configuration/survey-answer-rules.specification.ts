import { PlaceholderText } from "./placeholder-text.value-object.js";
import { SuiteSettings } from "./suite-settings.value-object.js";
import type {
  AnsweredRunner,
  AnsweredTool,
  PublishedValues,
  SurveyAnswer,
} from "./survey-answer.value-object.js";

const TYPED_ANSWER_FIELDS: readonly (keyof AnsweredRunner)[] = [
  "language",
  "directory",
  "command",
  "activate",
  "env",
];

export class SurveyAnswerRules {
  constructor(private readonly keys: PublishedValues | null) {}

  isSatisfiedBy(answer: SurveyAnswer): boolean {
    return this.refusalOf(answer) === null;
  }

  refusalOf(answer: SurveyAnswer): string | null {
    const froms = new Set<string>();
    const reserved = new Set<string>(TYPED_ANSWER_FIELDS);

    for (const runner of answer.runners) {
      if (froms.has(runner.from)) {
        return `two runners come from ${runner.from}`;
      }

      froms.add(runner.from);

      const refused =
        this.keys === null
          ? undefined
          : SuiteSettings.of(this.keys).refused(this.suiteValuesOf(runner))[0];

      if (refused !== undefined) {
        return `a runner of ${runner.from} answers ${refused.field} ${refused.value}, which no installed sensor reads (they read: ${refused.allowed.join(", ")})`;
      }

      for (const text of this.runnerTexts(runner)) {
        if (!PlaceholderText.of(text).isWellFormed()) {
          return `a runner of ${runner.from} holds a brace that is not a placeholder`;
        }
      }

      for (const key of Object.keys(runner.settings ?? {})) {
        if (reserved.has(key)) {
          return `a runner of ${runner.from} sets ${key}, which core writes itself`;
        }
      }

      const prefixed = this.prefixedKeys(runner.settings ?? {});

      if (prefixed !== null) {
        return `a runner of ${runner.from} sets ${prefixed[0]} and ${prefixed[1]}, which cannot both be keys`;
      }
    }

    for (const tool of answer.tools) {
      for (const from of tool.needed_by) {
        if (!froms.has(from)) {
          return `tool ${tool.name} is needed by ${from}, which is no runner`;
        }
      }

      const texts = this.toolTexts(tool);

      for (const text of texts) {
        if (!PlaceholderText.of(text).isWellFormed()) {
          return `tool ${tool.name} holds a brace that is not a placeholder`;
        }
      }

      if (
        new Set(tool.needed_by).size > 1 &&
        texts.some((text) => PlaceholderText.of(text).holdsPlaceholder())
      ) {
        return `tool ${tool.name} holds a placeholder but is needed by more than one runner`;
      }
    }

    return null;
  }

  private toolTexts(tool: AnsweredTool): string[] {
    return [
      ...tool.command,
      tool.installs,
      ...(tool.prepare ?? []).flatMap((argv) => argv),
    ];
  }

  private runnerTexts(runner: AnsweredRunner): string[] {
    return [
      runner.command,
      ...(runner.activate === undefined ? [] : [runner.activate]),
      ...Object.values(runner.settings ?? {}),
    ];
  }

  private prefixedKeys(
    settings: Record<string, string>,
  ): [string, string] | null {
    const keys = Object.keys(settings).sort();

    for (const key of keys) {
      const longer = keys.find((other) => other.startsWith(`${key}.`));

      if (longer !== undefined) {
        return [key, longer];
      }
    }

    return null;
  }

  private suiteValuesOf(runner: AnsweredRunner): Record<string, unknown> {
    return { language: runner.language, ...runner.settings };
  }
}
