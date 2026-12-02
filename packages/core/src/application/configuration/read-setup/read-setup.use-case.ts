import type { ConfigurationPorts } from "../../../domain/configuration/configuration-ports.port.js";
import { SetupProgress } from "../../../domain/configuration/setup-progress.value-object.js";
import { SetupStep } from "../../../domain/configuration/setup-step.value-object.js";
import type { Survey } from "../../../domain/configuration/setup-survey.value-object.js";
import { SetupSurveyService } from "../services/setup-survey.service.js";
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

  private static reasonOf(error: unknown): string {
    return (
      (error as { messages?: string[] }).messages?.join("; ") ??
      (error as Error).message
    );
  }

  async execute({
    root,
    extract,
    onLine,
    scan,
  }: ReadSetupInput): Promise<SetupRead> {
    const ports = this.ports;
    const survey = () =>
      new SetupSurveyService(ports).survey({
        root,
        ...(scan === undefined ? {} : { scan }),
      });

    onLine(SetupStep.of("survey", "run").line());

    let read: Survey;

    try {
      read = await survey();
    } catch (error) {
      return {
        status: "unavailable",
        reason: ReadSetupUseCase.reasonOf(error),
      };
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
        return { status: "unavailable", reason: outcome.reason };
      }

      onLine(SetupStep.of("scan", "done").line());
    }

    onLine(SetupStep.of("reading", "run").line());

    if (scanned) {
      try {
        read = await survey();
      } catch (error) {
        return {
          status: "unavailable",
          reason: ReadSetupUseCase.reasonOf(error),
        };
      }
    }

    let doctor: DoctorRead;

    try {
      doctor = { status: "ok", report: ports.reads.diagnose(root) };
    } catch (error) {
      doctor = {
        status: "unavailable",
        reason: ReadSetupUseCase.reasonOf(error),
      };
    }

    onLine(SetupStep.of("reading", "done").line());

    return { status: "ok", survey: read, doctor };
  }
}
