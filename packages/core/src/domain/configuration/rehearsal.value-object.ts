import type { PlannedChange } from "./setup-changes.value-object.js";
import type { SetupSurvey } from "./setup-survey.value-object.js";

export class Rehearsal {
  private constructor(private readonly survey: SetupSurvey) {}

  static of(survey: SetupSurvey): Rehearsal {
    return new Rehearsal(survey);
  }

  changes(planned: PlannedChange[]): PlannedChange[] {
    const testing = new Set(
      this.survey
        .checks()
        .filter((check) => check.runs_tests)
        .map((check) => check.id),
    );
    const rank = (change: PlannedChange) =>
      this.survey
        .runners()
        .findIndex((runner) => `tests-${runner.name}` === change.id);

    const kept = planned.filter(
      (change) =>
        change.id.startsWith("tool-") ||
        change.id.startsWith("tests-") ||
        (change.id.startsWith("plugin-") &&
          testing.has(change.id.slice("plugin-".length))),
    );
    const others = kept.filter((change) => !change.id.startsWith("tests-"));
    const runners = kept
      .filter((change) => change.id.startsWith("tests-"))
      .sort((a, b) => rank(a) - rank(b));
    const firstRunner = kept.findIndex((change) =>
      change.id.startsWith("tests-"),
    );

    if (firstRunner === -1) {
      return kept;
    }

    const before = others.filter(
      (change) => kept.indexOf(change) < firstRunner,
    );
    const after = others.filter((change) => kept.indexOf(change) > firstRunner);

    return [...before, ...runners, ...after];
  }
}
