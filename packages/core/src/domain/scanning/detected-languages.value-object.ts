import type { ScanSink } from "../run/scan-sink.port.js";
import { type Gap, OutsideFix } from "../sensing/gap.value-object.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { InstalledScanner } from "./scanners.port.js";

export interface DetectLanguagesInput {
  readonly root: RepositoryRoot;
  readonly scanners: readonly InstalledScanner[];
  readonly sink: ScanSink;
}

export class DetectedLanguages {
  private constructor(private readonly languages: readonly string[]) {}

  static of(languages: readonly string[]): DetectedLanguages {
    return new DetectedLanguages([...languages]);
  }

  isEmpty(): boolean {
    return this.languages.length === 0;
  }

  gaps(): Gap[] {
    return this.isEmpty()
      ? [
          {
            id: "scanners:none-claims-files",
            line: "no installed scanner reads this repository's files",
            needs: ["scanner"],
            fix: new OutsideFix(
              "run recognizer plugins to see what is installed; the README says how to get the official scanners",
            ),
          },
        ]
      : [];
  }
}
