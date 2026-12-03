import { DetectedLanguages } from "../scanning/detected-languages.value-object.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { DocumentParser } from "./document-validators.port.js";
import type { ManifestCommandReader } from "./installed-sensors.value-object.js";
import type { ProgramRun, ProgramRunOptions } from "./programs.port.js";
import {
  CHECK_TIMEOUT_MS,
  type CheckableSensor,
  type CheckOptions,
  type CheckRunner,
  SensorAnswer,
  type SensorReport,
} from "./sensor-check.value-object.js";
import { SensorCommand } from "./sensor-command.value-object.js";

export class Sensor {
  readonly name: string;
  readonly command: SensorCommand;
  private readonly manifest: readonly string[] | undefined;

  constructor(fields: CheckableSensor) {
    this.name = fields.name;
    this.command = new SensorCommand(fields.command);
    this.manifest = fields.manifest;
  }

  checkable(): boolean {
    return this.command.checkable(this.manifest);
  }

  manifestCommand(root: RepositoryRoot): string[] {
    return (this.manifest ?? []).map((item) =>
      item.split("{repository}").join(root.value),
    );
  }

  checkArguments(root: RepositoryRoot, options: CheckOptions): string[] {
    return this.command.checkArguments(root, options.run === true, options);
  }

  checkRunOptions(
    root: RepositoryRoot,
    options: CheckOptions,
  ): ProgramRunOptions {
    return {
      cwd: root.value,
      ...(options.run === true ? {} : { timeoutMs: CHECK_TIMEOUT_MS }),
      ...(options.languages === undefined
        ? {}
        : {
            env: DetectedLanguages.of(options.languages).checkEnvironment(),
          }),
    };
  }

  guideArguments(): string[] {
    return [...(this.command.splitAtRun()?.prefix ?? []), "guide"];
  }

  unchecked(): SensorReport {
    return this.ready(false);
  }

  undemanded(): SensorReport {
    return this.ready(true);
  }

  report(
    root: RepositoryRoot,
    options: CheckOptions,
    read: ManifestCommandReader,
    run: CheckRunner,
    parse: DocumentParser,
  ): SensorReport {
    if (!this.checkable()) {
      return this.unchecked();
    }

    const declared = read(this.manifestCommand(root));

    if (declared.ok && !declared.manifest.check) {
      return this.undemanded();
    }

    return this.checked(
      run(
        this.checkArguments(root, options),
        this.checkRunOptions(root, options),
      ),
      parse,
    );
  }

  checked(run: ProgramRun, parse: DocumentParser): SensorReport {
    if (!run.started) {
      return this.notInstalled();
    }

    if (run.timedOut === true) {
      return this.unanswered("it timed out");
    }

    if (run.status !== 0) {
      return this.unanswered(
        this.failure(run.stderr, `exit status ${run.status}`),
      );
    }

    const answer = SensorAnswer.read(run.stdout, parse);

    if (answer === null) {
      return this.unanswered(
        this.failure(run.stderr, "it printed no readable gaps"),
      );
    }

    return this.answered(answer);
  }

  notInstalled(): SensorReport {
    return {
      name: this.name,
      ready: false,
      checked: true,
      gaps: [
        {
          code: "sensors-missing",
          suite: null,
          line: this.command.notInstalled(),
        },
      ],
      notes: [],
    };
  }

  unanswered(why: string): SensorReport {
    return {
      name: this.name,
      ready: false,
      checked: true,
      gaps: [
        {
          code: "check-failed",
          suite: null,
          line: `the readiness check of ${this.name} did not answer: ${why}`,
        },
      ],
      notes: [],
    };
  }

  answered(answer: SensorAnswer): SensorReport {
    return {
      name: this.name,
      ready: answer.gaps.length === 0,
      checked: true,
      gaps: answer.gaps,
      notes: answer.notes,
      ...(answer.work === undefined ? {} : { work: answer.work }),
    };
  }

  failure(stderr: string, fallback: string): string {
    return (
      stderr
        .split("\n")
        .map((line) => line.trim())
        .find((line) => line !== "") ?? fallback
    );
  }

  private ready(checked: boolean): SensorReport {
    return {
      name: this.name,
      ready: true,
      checked,
      gaps: [],
      notes: [],
    };
  }
}
