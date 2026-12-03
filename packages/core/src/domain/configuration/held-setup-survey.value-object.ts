import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { SetupRunId } from "./setup-run-id.value-object.js";
import type { HeldSurvey } from "./setup-survey.repository.js";
import type { Survey } from "./setup-survey.value-object.js";

export class HeldSetupSurvey {
  private constructor(
    private readonly held: HeldSurvey,
    private readonly run: SetupRunId,
    private readonly root: RepositoryRoot,
  ) {}

  static of(
    held: HeldSurvey,
    run: SetupRunId,
    root: RepositoryRoot,
  ): HeldSetupSurvey {
    return new HeldSetupSurvey(held, run, root);
  }

  survey(): Survey | null {
    return this.held.held && this.held.survey.repository === this.root.value
      ? this.held.survey
      : null;
  }

  refusal(): string {
    return `no survey of this repository is held for setup run ${this.run.value}; open setup again to survey it`;
  }
}
