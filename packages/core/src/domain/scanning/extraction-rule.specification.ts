import type { Extraction } from "../extraction.js";

export type ExtractionDecision =
  | { run: true; reason: string }
  | { run: false; commit: string };

export interface ExtractionLanguage {
  readonly language: string;
  readonly cached: Extraction | null;
}

export interface ExtractionFacts {
  readonly force: boolean;
  readonly commit: string | null;
  readonly dirty: boolean;
  readonly languages: readonly ExtractionLanguage[];
}

export class ExtractionRule {
  private constructor(private readonly facts: ExtractionFacts) {}

  static of(facts: ExtractionFacts): ExtractionRule {
    return new ExtractionRule({
      ...facts,
      languages: [...facts.languages],
    });
  }

  precheck(): ExtractionDecision | null {
    const { force, commit, dirty, languages } = this.facts;

    if (force) {
      return { run: true, reason: "forced" };
    }

    if (commit === null) {
      return { run: true, reason: "no-commit" };
    }

    if (languages.length === 0) {
      return { run: true, reason: "no-languages" };
    }

    for (const { language, cached } of languages) {
      if (cached === null) {
        return { run: true, reason: `no-scan:${language}` };
      }
    }

    for (const { cached } of languages) {
      if (cached?.commit !== commit) {
        return { run: true, reason: "commit-changed" };
      }
    }

    if (dirty || languages.some((one) => one.cached?.modified !== false)) {
      return { run: true, reason: "dirty" };
    }

    return null;
  }

  conclude(installed: ReadonlyMap<string, string | null>): ExtractionDecision {
    const early = this.precheck();

    if (early !== null) {
      return early;
    }

    for (const { language, cached } of this.facts.languages) {
      const version = installed.get(language) ?? null;

      if (version === null) {
        return { run: true, reason: `scanner-unavailable:${language}` };
      }

      if (cached?.scanner.version !== version) {
        return { run: true, reason: `scanner-version:${language}` };
      }
    }

    return { run: false, commit: this.facts.commit as string };
  }
}
