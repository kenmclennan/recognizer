import type { PolicyRule } from "../../../domain/analysis/policy-rule.value-object.js";
import type { ConfigurationPorts } from "../../../domain/configuration/configuration-ports.port.js";
import { GapNotes } from "../../../domain/configuration/gap-notes.value-object.js";
import { PolicyCoverage } from "../../../domain/configuration/policy-coverage.value-object.js";
import { ScannedLanguages } from "../../../domain/configuration/scanned-languages.value-object.js";
import { SetupPath } from "../../../domain/configuration/setup-path.value-object.js";
import {
  SURVEY_VERSION,
  type Survey,
} from "../../../domain/configuration/setup-survey.value-object.js";
import {
  type PluginAnswer,
  type PublishedValues,
  SurveyAnswers,
} from "../../../domain/configuration/survey-answer.value-object.js";
import { SurveyFacts } from "../../../domain/configuration/survey-facts.value-object.js";
import { SurveyFixes } from "../../../domain/configuration/survey-fixes.value-object.js";
import { SurveyListing } from "../../../domain/configuration/survey-listing.value-object.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { LanguageRule } from "../../../domain/language-rule.js";
import type { Repository } from "../../../domain/repository.js";
import { SETUP_LISTING } from "../../../domain/shared/repository-files.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface SurveyRequestInput {
  root: RepositoryRoot;
  scan?: Repository;
}

export class SetupSurveyService {
  constructor(private readonly ports: ConfigurationPorts) {}

  private static readPolicy(
    ports: ConfigurationPorts,
    root: RepositoryRoot,
  ): readonly PolicyRule[] | null {
    try {
      return ports.policy.rules(root);
    } catch {
      return null;
    }
  }

  private static publishedValues(
    ports: ConfigurationPorts,
    answers: PluginAnswer[],
    root: RepositoryRoot,
  ): PublishedValues | null {
    const answered = answers.some(
      (one) => "answer" in one && one.answer.runners.length > 0,
    );

    if (!answered) {
      return null;
    }

    return ports.keyOwners.schemas(root).schema.keys;
  }

  private static languageDisplayOf(
    rules: readonly LanguageRule[],
  ): Record<string, string> {
    const names: Record<string, string> = {};

    for (const rule of rules) {
      if (
        rule.display !== undefined &&
        rule.display !== "" &&
        !(rule.name in names)
      ) {
        names[rule.name] = rule.display;
      }
    }

    return names;
  }

  async survey({ root, scan }: SurveyRequestInput): Promise<Survey> {
    const ports = this.ports;

    if (ports.files.children(SetupPath.of(root.value)) === null) {
      throw new InvalidRequest([`repository is not a directory: ${root}`]);
    }

    const listing = ports.listing.list(root, SETUP_LISTING);
    const files = SurveyListing.of(
      listing.from === "none" ? [] : listing.paths,
    ).files();
    const { present: configured, document } = ports.config.setupDocument(root);
    const scans = scan ?? ports.reads.cachedScans(root);
    const facts = SurveyFacts.of(configured, document);
    const suites = facts.suites(files);
    const answers = await ports.plugins.answers({
      root: root.value,
      files,
      suites: suites.map((suite) => ({
        language: suite.language,
        directory: suite.directory,
      })),
    });
    const assembled = SurveyAnswers.of(answers).assembled(
      root,
      new Set(suites.map((suite) => suite.name)),
      SetupSurveyService.publishedValues(ports, answers, root),
    );
    const describers = ports.reads.describers();
    const checks = facts.checks({
      sensors: ports.reads.sensors(),
      describers,
    });
    const policyPresent = ports.policy.present(root);

    return {
      survey_version: SURVEY_VERSION,
      version: ports.version,
      language_display: SetupSurveyService.languageDisplayOf(
        ports.reads.languageRules(),
      ),
      repository: root.value,
      configured,
      files:
        scans === null
          ? null
          : facts.marked(ScannedLanguages.of(scans).languages(), suites),
      checks,
      runners: assembled.runners,
      notes: [
        ...assembled.notes,
        ...GapNotes.of(files, ports.reads.languageRules()).notes(
          assembled.runners,
          suites,
          assembled.notes,
        ),
      ],
      tools: assembled.tools,
      fixes: SurveyFixes.of(ports.reads.diagnose(root)).offered(checks),
      suites,
      policy: PolicyCoverage.of(
        SetupSurveyService.readPolicy(ports, root),
        scans,
      ).survey(policyPresent),
    };
  }
}
