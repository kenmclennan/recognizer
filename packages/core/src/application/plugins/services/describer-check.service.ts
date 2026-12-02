import {
  type DescriberCheck,
  type DescriberCheckRun,
  NO_RUN_LINE,
  SensorCommand,
} from "../../../domain/plugins/sensor-command.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export class DescriberCheckService {
  constructor(private readonly run: DescriberCheckRun) {}

  probe(root: RepositoryRoot, command: readonly string[]): DescriberCheck {
    const split = new SensorCommand(command).splitAtRun();

    if (split === null) {
      return { kind: "no-run" };
    }

    const words = split.prefix.map((item) =>
      item.split("{repository}").join(root.value),
    );
    const program = words[0] as string;
    const result = this.run(program, [...words.slice(1), "check"], root.value);

    return result.started && result.status === 0
      ? { kind: "passed" }
      : {
          kind: "failed",
          program,
          words,
          started: result.started,
          status: result.status,
        };
  }

  gaps(root: RepositoryRoot, command: readonly string[]): string[] {
    const check = this.probe(root, command);

    if (check.kind === "passed") {
      return [];
    }

    if (check.kind === "no-run") {
      return [NO_RUN_LINE];
    }

    return [
      check.started
        ? `${check.program} check exited ${check.status ?? "without a status"}`
        : `${check.program} check could not be started`,
    ];
  }
}
