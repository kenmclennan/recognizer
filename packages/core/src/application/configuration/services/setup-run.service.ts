import type { PlannedChange } from "../../../domain/configuration/setup-changes.value-object.js";
import type {
  RunningSetupProgram,
  SetupPrograms,
} from "../../../domain/configuration/setup-programs.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface Ran {
  ok: boolean;
  output: string;
  command: string[];
  status: number | null;
}

export class SetupRunService {
  constructor(
    private readonly programs: SetupPrograms,
    private readonly root: RepositoryRoot,
  ) {}

  async runChange(
    change: PlannedChange,
    stopped: () => boolean,
    track: (running: RunningSetupProgram | null) => void,
    onStep: (
      step: number,
      steps: number,
      argv: string[],
      state: "running" | "done",
    ) => void = () => {},
  ): Promise<Ran> {
    let output = "";
    let command: string[] = [];
    let status: number | null = 0;
    const steps = change.steps.length;

    for (const [at, { argv, cwd }] of change.steps.entries()) {
      if (stopped()) {
        return {
          ok: false,
          output: `${output}stopped\n`,
          command,
          status: 143,
        };
      }

      command = argv;

      const [program, ...args] = argv;

      onStep(at + 1, steps, argv, "running");

      const running = this.programs.start(program as string, args, { cwd });

      track(running);

      const result = await running.result;

      track(null);

      output += `${result.stdout}${result.stderr}`;
      status = result.status;

      if (!result.started) {
        return {
          ok: false,
          output: `${output}${program} could not be started\n`,
          command,
          status,
        };
      }

      if (result.stopped === true || result.status !== 0) {
        return {
          ok: false,
          output: result.stopped === true ? `${output}stopped\n` : output,
          command,
          status,
        };
      }

      onStep(at + 1, steps, argv, "done");
    }

    return { ok: true, output, command, status };
  }

  async undoChanges(
    completed: { change: PlannedChange; index: number }[],
    emit: (index: number, note: string) => void,
  ): Promise<void> {
    for (const { change, index } of [...completed].reverse()) {
      if (change.undo !== undefined) {
        const [program, ...args] = change.undo;

        await this.programs.start(program as string, args, {
          cwd: this.root.value,
        }).result;
      }

      emit(index, change.undo_note ?? "");
    }
  }
}
