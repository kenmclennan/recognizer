import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Survey } from "../../src/index.js";

export class SurveyFactory {
  private readonly examples = join(
    dirname(fileURLToPath(import.meta.url)),
    "../../../../schema/setup-survey-examples/valid",
  );

  loom(): Survey {
    return JSON.parse(
      readFileSync(join(this.examples, "loom.json"), "utf8"),
    ) as Survey;
  }

  of(repository: string): Survey {
    return { ...this.loom(), repository };
  }
}
