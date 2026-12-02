import { type LanguageRule, readsPath } from "../language-rule.js";
import { OrderedText } from "./ordered-text.value-object.js";
import type {
  SurveyNote,
  SurveyRunner,
  SurveySuite,
} from "./setup-survey.value-object.js";

export class GapNotes {
  private constructor(private readonly largest: [string, number] | undefined) {}

  static of(files: string[], rules: readonly LanguageRule[]): GapNotes {
    const counts = new Map<string, number>();
    const listed = new Set(files);

    for (const file of files) {
      const languages = new Set(
        rules
          .filter((rule) => readsPath(rule, file, (path) => listed.has(path)))
          .map((rule) => rule.name),
      );

      for (const language of languages) {
        counts.set(language, (counts.get(language) ?? 0) + 1);
      }
    }

    const [top] = [...counts].sort(
      ([a, x], [b, y]) => y - x || OrderedText.of(a).compareTo(b),
    );

    return new GapNotes(top);
  }

  notes(
    runners: SurveyRunner[],
    suites: SurveySuite[],
    notes: SurveyNote[],
  ): SurveyNote[] {
    if (this.largest === undefined) {
      return [];
    }

    const [language, count] = this.largest;
    const covered =
      runners.some((one) => one.language === language) ||
      suites.some((one) => one.language === language) ||
      notes.some((one) => one.language === language);

    return covered
      ? []
      : [
          {
            language,
            directory: ".",
            text: `${language} is the largest language here (${count} files) and no test runner was found for it, so a sensor that runs tests will cover only part of this repository`,
          },
        ];
  }
}
