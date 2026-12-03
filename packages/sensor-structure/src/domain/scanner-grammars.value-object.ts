import type { InstalledPlugin } from "@recognizer/core";

export interface GrammarGap {
  readonly code: string;
  readonly suite: null;
  readonly line: string;
}

interface PublishedGrammar {
  readonly name?: unknown;
  readonly vocabulary?: unknown;
}

export class ScannerGrammars {
  constructor(private readonly scanner: InstalledPlugin) {}

  gaps(): GrammarGap[] {
    const program = this.scanner.programName();
    const missing = this.withoutVocabulary();
    const fieldless = this.withoutFields();

    return [
      ...(missing.length === 0
        ? []
        : [
            {
              code: "grammar-vocabulary",
              suite: null,
              line: `${program} publishes no vocabulary for the ${missing.join(", ")} grammar, so structural analysis reads comments and literals into fingerprints and treats no function shape as trivial`,
            },
          ]),
      ...(fieldless.length === 0
        ? []
        : [
            {
              code: "grammar-fields",
              suite: null,
              line: `${program} publishes no fields declaration for the ${fieldless.join(", ")} grammar, so it is unknown whether structural analysis can name a function or count operator-based complexity`,
            },
          ]),
    ];
  }

  private withoutVocabulary(): string[] {
    return this.grammars()
      .filter((entry) => !this.hasVocabulary(entry))
      .map((entry) => String(entry.name));
  }

  private withoutFields(): string[] {
    return this.grammars()
      .filter((entry) => {
        if (!this.hasVocabulary(entry)) {
          return false;
        }

        const fields = (entry.vocabulary as { fields?: unknown }).fields;

        return (
          typeof fields !== "object" || fields === null || Array.isArray(fields)
        );
      })
      .map((entry) => String(entry.name));
  }

  private hasVocabulary(entry: PublishedGrammar): boolean {
    return entry.vocabulary !== undefined && entry.vocabulary !== null;
  }

  private grammars(): PublishedGrammar[] {
    return (this.scanner.manifest.languages ?? []).flatMap((language) => {
      const grammars = (language as { grammars?: unknown }).grammars;

      return Array.isArray(grammars) ? (grammars as PublishedGrammar[]) : [];
    });
  }
}
