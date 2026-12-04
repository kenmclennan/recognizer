import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  RepositoryRoot,
  SetupSurvey,
  type SurveySections,
} from "../../src/index.js";

export type SurveyDocument = Omit<SurveySections, "notes"> & {
  readonly survey_version: 1;
  readonly repository: string;
  readonly notes?: SurveySections["notes"];
};

export class SurveyFactory {
  private readonly examples = join(
    this.repositoryRoot(),
    "schema/setup-survey-examples/valid",
  );

  loomDocument(): SurveyDocument {
    return JSON.parse(
      readFileSync(join(this.examples, "loom.json"), "utf8"),
    ) as SurveyDocument;
  }

  documentOf(repository: string): SurveyDocument {
    return { ...this.loomDocument(), repository };
  }

  loom(): SetupSurvey {
    return this.from(this.loomDocument());
  }

  of(repository: string): SetupSurvey {
    return this.from(this.documentOf(repository));
  }

  from(document: SurveyDocument): SetupSurvey {
    const { survey_version, repository, notes, ...sections } = document;

    return SetupSurvey.of(RepositoryRoot.of(repository), {
      ...sections,
      notes: notes ?? [],
    });
  }

  private repositoryRoot(): string {
    let at = dirname(fileURLToPath(import.meta.url));

    while (!existsSync(join(at, "schema/setup-survey-examples"))) {
      at = dirname(at);
    }

    return at;
  }
}
