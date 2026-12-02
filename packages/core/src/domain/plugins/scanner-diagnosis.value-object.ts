import {
  CASK_UPGRADE,
  type InstalledPlugin,
} from "./installed-plugin.entity.js";
import { ManifestGrammars } from "./manifest-grammars.value-object.js";
import type { PluginFacts } from "./plugin-manifest.value-object.js";
import { ScanSchemaVersion } from "./scan-schema-version.value-object.js";
import { ScannerClaims } from "./scanner-claims.value-object.js";
import {
  ProblemFix,
  ProblemSubject,
  type RawProblem,
} from "./setup-problem.value-object.js";

export interface ScannerSettings {
  readonly named: Record<string, string>;
  readonly install: Record<string, string>;
}

export class ScannerDiagnosis {
  constructor(
    private readonly scanners: readonly InstalledPlugin[],
    private readonly settings: ScannerSettings,
    private readonly facts: PluginFacts,
  ) {}

  problems(languages: readonly string[]): RawProblem[] {
    const found: RawProblem[] = [];

    if (this.scanners.length === 0) {
      found.push(
        new ProblemSubject("scanners").problem(
          "scanner-missing",
          "no scanner is installed",
          new ProblemFix(
            "install a scanner that claims a language: recognizer plugins lists what is installed",
          ),
        ),
      );
    }

    const all = [
      ...new Set([...languages, ...Object.keys(this.settings.named)]),
    ].sort();

    for (const language of all) {
      found.push(...this.languageProblems(language));
    }

    return found;
  }

  private languageProblems(language: string): RawProblem[] {
    const claims = new ScannerClaims(this.scanners);
    const choice = claims.choose(language, this.settings.named[language]);
    const owner = new ProblemSubject(language);

    if (!choice.ok) {
      const setting = (name: string) =>
        `recognizer config scanners.${language} ${name}`;

      if (choice.reason === "not-installed") {
        const wanted = this.settings.named[language];

        return [
          owner.problem(
            "scanner-missing",
            choice.message,
            new ProblemFix(
              wanted === undefined
                ? `install a scanner that claims ${language}: recognizer plugins lists what is installed`
                : `install recognizer-scan-${wanted}`,
            ),
          ),
        ];
      }

      if (choice.reason === "ambiguous-scanner") {
        return [
          owner.problem(
            "scanner-ambiguous",
            choice.message,
            new ProblemFix(choice.claimants.map(setting).join(" or ")),
          ),
        ];
      }

      return [
        owner.problem(
          "scanner-choice",
          choice.message,
          new ProblemFix(
            choice.claimants.length === 0
              ? `recognizer config --unset scanners.${language}`
              : choice.claimants.map(setting).join(" or "),
          ),
        ),
      ];
    }

    const scanner = choice.scanner;
    const program = `recognizer-scan-${scanner.name}`;
    const installLine = this.settings.install[program];
    const reinstall = new ProblemFix(installLine ?? scanner.manifest.install);
    const found: RawProblem[] = [
      ...owner.protocolProblems({
        program,
        manifest: scanner.manifest,
        judgement: scanner.judgement,
        installLine: installLine ?? null,
        current: this.facts.protocol,
      }),
    ];

    const line = scanner.scanSchemaMessage(
      ScanSchemaVersion.of(this.facts),
      installLine ?? undefined,
    );

    if (line !== null) {
      found.push(
        owner.problem(
          "plugin-scan-schema",
          line,
          scanner.schema === "newer" ? new ProblemFix(CASK_UPGRADE) : reinstall,
        ),
      );
    }

    const grammars = new ManifestGrammars(scanner.manifest);

    if (grammars.withoutVocabulary().length > 0) {
      found.push(
        owner.problem(
          "plugin-grammar-vocabulary",
          grammars.vocabularyMessage(program),
          reinstall,
        ),
      );
    }

    if (grammars.withoutFields().length > 0) {
      found.push(
        owner.problem(
          "plugin-grammar-fields",
          grammars.fieldsMessage(program),
          reinstall,
        ),
      );
    }

    const reporter = claims
      .claimants(language)
      .find((one) => one !== scanner && one.manifest.reports_tests === true);

    if (reporter !== undefined && scanner.manifest.reports_tests !== true) {
      found.push(
        owner.problem(
          "plugin-tests-report",
          `${program} does not declare reports_tests, though recognizer-scan-${reporter.name} does for ${language}, so tests kept inside source files are not hashed and the repository reads as out of date`,
          reinstall,
          "warning",
        ),
      );
    }

    return found;
  }
}
