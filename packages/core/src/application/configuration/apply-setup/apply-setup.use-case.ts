import type {
  ConfigurationPorts,
  SetupDoctorReport,
} from "../../../domain/configuration/configuration-ports.port.js";
import type { PlannedChange } from "../../../domain/configuration/setup-changes.value-object.js";
import type {
  SetupEntry,
  SetupRunOutcome,
} from "../../../domain/configuration/setup-event.event.js";
import type { RunningSetupProgram } from "../../../domain/configuration/setup-programs.port.js";
import { NoStop } from "../../../domain/configuration/setup-stop.port.js";
import { ScanInProgress } from "../../../domain/run/scan-status.value-object.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { SetupRunService } from "../services/setup-run.service.js";
import { SetupSnapshotService } from "../services/setup-snapshot.service.js";
import type {
  ApplyResultEvent,
  ApplySetup,
  ApplySetupInput,
} from "./apply-setup.port.js";

export class ApplySetupUseCase implements ApplySetup {
  constructor(private readonly ports: ConfigurationPorts) {}

  private static entryOf(
    change: PlannedChange,
    ran: { output: string; command: string[]; status: number | null },
    durationMs: number,
    reason: string | undefined,
  ): SetupEntry {
    return {
      name: change.id,
      command:
        ran.command.length === 0 ? (change.steps[0]?.argv ?? []) : ran.command,
      status: ran.status,
      durationMs,
      output: ran.output,
      ...(reason === undefined ? {} : { reason }),
    };
  }

  async execute(
    input: ApplySetupInput,
  ): Promise<SetupRunOutcome<ApplyResultEvent>> {
    const ports = this.ports;

    const { root, changes, onEvent } = input;
    const stop = input.stop ?? new NoStop();
    const onEntry = input.onEntry ?? (() => {});
    const status = ports.lock.status(root);

    if (status.running) {
      stop.settled();

      return {
        status: "refused",
        reason: new ScanInProgress(status).refusalReason(),
      };
    }

    const snapshots = new SetupSnapshotService(ports.files, root);
    const runner = new SetupRunService(ports.programs, root);
    const snapshot = snapshots.snapshotOf(changes);
    const completed: { change: PlannedChange; index: number }[] = [];
    let current: RunningSetupProgram | null = null;

    stop.onRequest(() => current?.kill());

    const finish = (ok: boolean, doctor: SetupDoctorReport | null) => {
      const result: ApplyResultEvent = { event: "result", ok, doctor };

      onEvent(result);

      return { status: "finished" as const, ok, result };
    };

    try {
      onEvent({
        event: "start",
        total: changes.length,
        commands: changes.reduce((sum, change) => sum + change.steps.length, 0),
      });

      for (const [index, change] of changes.entries()) {
        onEvent({ event: "change", index, state: "running", output: "" });

        const began = ports.clock.awake();
        const ran = await runner.runChange(
          change,
          () => stop.requested(),
          (running) => {
            current = running;
          },
          (step, steps, argv, state) =>
            onEvent({
              event: "command",
              index,
              step,
              steps,
              command: argv.join(" "),
              state,
            }),
        );

        if (ran.ok) {
          completed.push({ change, index });
          onEntry(
            ApplySetupUseCase.entryOf(
              change,
              ran,
              ports.clock.awake() - began,
              undefined,
            ),
          );
          onEvent({
            event: "change",
            index,
            state: "done",
            output: ran.output,
          });

          continue;
        }

        onEntry(
          ApplySetupUseCase.entryOf(
            change,
            ran,
            ports.clock.awake() - began,
            `${change.id} failed`,
          ),
        );
        onEvent({
          event: "change",
          index,
          state: "failed",
          output: ran.output,
        });
        snapshots.restore(snapshot);
        await runner.undoChanges(completed, (at, note) =>
          onEvent({
            event: "change",
            index: at,
            state: "undone",
            output: note,
          }),
        );

        return finish(false, null);
      }

      let doctor: SetupDoctorReport | null = null;

      onEvent({ event: "doctor", state: "running" });

      try {
        doctor = ports.reads.diagnose(root);
      } catch {
        doctor = null;
      }

      onEvent({ event: "doctor", state: "done" });

      return finish(true, doctor);
    } finally {
      stop.settled();
    }
  }
}
