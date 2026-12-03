import type { PolicyRule } from "../../../domain/analysis/policy-rule.value-object.js";
import type { ConfigurationPorts } from "../../../domain/configuration/configuration-ports.port.js";
import { GapNotes } from "../../../domain/configuration/gap-notes.value-object.js";
import { PolicyCoverage } from "../../../domain/configuration/policy-coverage.value-object.js";
import { ScannedLanguages } from "../../../domain/configuration/scanned-languages.value-object.js";
import { SetupPath } from "../../../domain/configuration/setup-path.value-object.js";
import { SetupProgress } from "../../../domain/configuration/setup-progress.value-object.js";
import { SetupReadFailure } from "../../../domain/configuration/setup-read-failure.value-object.js";
import { SetupStep } from "../../../domain/configuration/setup-step.value-object.js";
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
import type { InstalledPlugin } from "../../../domain/plugins/installed-plugin.entity.js";
import { RegisteredPluginSet } from "../../../domain/plugins/registered-plugin-set.value-object.js";
import type { Repository } from "../../../domain/repository.js";
import { SETUP_LISTING } from "../../../domain/shared/repository-files.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  DoctorRead,
  ReadSetup,
  ReadSetupInput,
  SetupRead,
} from "./read-setup.port.js";

export class ReadSetupUseCase implements ReadSetup {
  constructor(private readonly ports: ConfigurationPorts) {}

  private translated(scanLine: string): string | null {
    let value: unknown;

    try {
      value = this.ports.json.parse(scanLine);
    } catch {
      return null;
    }

    return SetupProgress.of(value).line();
  }

  private policyRules(root: RepositoryRoot): readonly PolicyRule[] | null {
    try {
      return this.ports.policy.rules(root);
    } catch {
      return null;
    }
  }

  private publishedValues(
    answers: PluginAnswer[],
    root: RepositoryRoot,
  ): PublishedValues | null {
    const answered = answers.some(
      (one) => "answer" in one && one.answer.runners.length > 0,
    );

    if (!answered) {
      return null;
    }

    return this.ports.keyOwners.schemas(root).schema.keys;
  }

  private surveyedScanners(): InstalledPlugin[] {
    const reads = this.ports.plugins.installedReads();

    return new RegisteredPluginSet(reads.registered)
      .discover(reads.reader(), this.ports.plugins.pluginFacts(), ["scanner"])
      .plugins.filter((plugin) => plugin.manifest.setup_survey !== undefined);
  }

  private languageDisplay(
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

  private async survey(
    root: RepositoryRoot,
    scan: Repository | undefined,
  ): Promise<Survey> {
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
    const answers = await ports.plugins.answers(
      {
        root: root.value,
        files,
        suites: suites.map((suite) => ({
          language: suite.language,
          directory: suite.directory,
        })),
      },
      this.surveyedScanners(),
    );
    const assembled = SurveyAnswers.of(answers).assembled(
      root,
      new Set(suites.map((suite) => suite.name)),
      this.publishedValues(answers, root),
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
      language_display: this.languageDisplay(ports.reads.languageRules()),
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
      policy: PolicyCoverage.of(this.policyRules(root), scans).survey(
        policyPresent,
      ),
    };
  }

  private doctor(root: RepositoryRoot): DoctorRead {
    try {
      return { status: "ok", report: this.ports.reads.diagnose(root) };
    } catch (error) {
      return {
        status: "unavailable",
        reason: SetupReadFailure.thrown(error).reason(),
      };
    }
  }

  async execute({
    root,
    parts,
    extract,
    onLine,
    scan,
    run,
  }: ReadSetupInput): Promise<SetupRead> {
    const ports = this.ports;

    onLine(SetupStep.of("survey", "run").line());

    let read: Survey;

    try {
      read = await this.survey(root, scan);
    } catch (error) {
      return { status: "unavailable", failure: SetupReadFailure.thrown(error) };
    }

    onLine(SetupStep.of("survey", "done").line());
    onLine(
      JSON.stringify({
        event: "language-display",
        names: read.language_display,
      }),
    );

    const scanned = extract && read.files === null;

    if (scanned) {
      onLine(SetupStep.of("scan", "run").line());

      const outcome = await ports.scan.extract(root, (scanLine) => {
        const translated = this.translated(scanLine);

        if (translated !== null) {
          onLine(translated);
        }
      });

      if (!outcome.ok) {
        return {
          status: "unavailable",
          failure: SetupReadFailure.reported(outcome.reason),
        };
      }

      onLine(SetupStep.of("scan", "done").line());
    }

    onLine(SetupStep.of("reading", "run").line());

    if (scanned) {
      try {
        read = await this.survey(root, scan);
      } catch (error) {
        return {
          status: "unavailable",
          failure: SetupReadFailure.thrown(error),
        };
      }
    }

    const doctor = parts === "survey-and-doctor" ? this.doctor(root) : null;

    onLine(SetupStep.of("reading", "done").line());

    if (run !== undefined) {
      ports.surveys.put(run, read);
    }

    return { status: "ok", survey: read, doctor };
  }
}
