import {
  DescriberCheck,
  type DescriberCheckResult,
} from "../../../domain/describing/describer-check.value-object.js";
import {
  type DescriberCheckRun,
  NO_RUN_LINE,
} from "../../../domain/plugins/sensor-command.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export class DescriberCheckService {
  constructor(private readonly run: DescriberCheckRun) {}

  probe(
    root: RepositoryRoot,
    command: readonly string[],
  ): DescriberCheckResult {
    return new DescriberCheck(command).probe(
      (program, args, cwd) => this.run(program, args, cwd.value),
      root,
    );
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
