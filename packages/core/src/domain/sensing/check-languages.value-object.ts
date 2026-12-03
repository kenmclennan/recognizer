export class CheckLanguages {
  static readonly LANGUAGES_VARIABLE = "RECOGNIZER_LANGUAGES";
  static readonly SCANNERS_VARIABLE = "RECOGNIZER_SCANNERS";

  private constructor(
    private readonly languages: readonly string[],
    private readonly chosen: ReadonlyMap<string, string>,
  ) {}

  static of(
    languages: readonly string[],
    named: Readonly<Record<string, string>>,
  ): CheckLanguages {
    const listed = [...new Set(languages)].sort();

    return new CheckLanguages(
      listed,
      new Map(
        listed.flatMap((language) => {
          const scanner = named[language];

          return scanner === undefined ? [] : [[language, scanner] as const];
        }),
      ),
    );
  }

  environment(): Record<string, string> {
    return {
      [CheckLanguages.LANGUAGES_VARIABLE]: this.languages.join(","),
      [CheckLanguages.SCANNERS_VARIABLE]: [...this.chosen]
        .map(([language, scanner]) => `${language}=${scanner}`)
        .join(","),
    };
  }
}
