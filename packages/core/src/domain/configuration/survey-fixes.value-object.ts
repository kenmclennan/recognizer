import { CommandWords } from "./command-words.value-object.js";
import type { SetupDoctorReport } from "./configuration-ports.port.js";
import { SetupCommandGrammar } from "./setup-command-grammar.specification.js";
import type { SurveyCheck, SurveyFix } from "./setup-survey.value-object.js";

export class SurveyFixes {
  private constructor(private readonly report: SetupDoctorReport) {}

  static of(report: SetupDoctorReport): SurveyFixes {
    return new SurveyFixes(report);
  }

  offered(checks: readonly SurveyCheck[]): SurveyFix[] {
    const offered = new Set(checks.map((check) => check.id));
    const grammar = new SetupCommandGrammar();

    return this.report.areas
      .flatMap((area) => area.problems)
      .filter((problem) => problem.severity === "problem")
      .filter(
        (problem) =>
          !(
            problem.code === "unregistered-plugin" &&
            offered.has(problem.subject)
          ),
      )
      .map((problem) => {
        const command = problem.fix.command;
        const runnable =
          command !== null &&
          grammar.isSatisfiedBy(
            CommandWords.parse(command).withoutRepository().argv,
          );

        return {
          code: problem.code,
          subject: problem.subject,
          title: problem.title,
          line: problem.line,
          fix_text: problem.fix.text,
          command: runnable ? command : null,
        };
      });
  }
}
