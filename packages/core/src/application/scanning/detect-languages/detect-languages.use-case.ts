import {
  DetectedLanguages,
  type DetectLanguagesInput,
} from "../../../domain/scanning/detected-languages.value-object.js";
import type { ScannerQueries } from "../../../domain/scanning/scanners.port.js";
import type { DetectLanguages } from "./detect-languages.port.js";

export class DetectLanguagesUseCase implements DetectLanguages {
  constructor(private readonly scanners: ScannerQueries) {}

  detect({ root, scanners, sink }: DetectLanguagesInput): string[] {
    const detected = this.scanners.detect(root, scanners);

    if (DetectedLanguages.of(detected).isEmpty()) {
      if (scanners.length === 0) {
        sink.say(
          "stderr",
          "no scanner is installed: recognizer plugins lists what is installed\n",
        );
      }

      sink.say("stderr", "no languages detected\n");
    }

    return detected;
  }
}
