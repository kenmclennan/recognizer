import type { ConfigurationPorts } from "../../../domain/configuration/configuration-ports.port.js";
import type { PlannedChange } from "../../../domain/configuration/setup-changes.value-object.js";
import type { SetupRunOutcome } from "../../../domain/configuration/setup-event.event.js";
import type { RunningSetupProgram } from "../../../domain/configuration/setup-programs.port.js";
import { NoStop } from "../../../domain/configuration/setup-stop.port.js";
import { ScanInProgress } from "../../../domain/run/scan-status.value-object.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { SetupRunService } from "../services/setup-run.service.js";
import { SetupSnapshotService } from "../services/setup-snapshot.service.js";
import type {
  TryResultEvent,
  TrySetup,
  TrySetupInput,
} from "./try-setup.port.js";

interface Gap {
  suite: string | null;
  line: string;
  output?: string;
}

export class TrySetupUseCase implements TrySetup {
  constructor(private readonly ports: ConfigurationPorts) {}

  private gapsOf(text: string): Gap[] | null {
    try {
      const parsed = this.ports.json.parse(text) as {
        sensors?: { gaps?: Gap[] }[];
      };

      return (parsed.sensors ?? []).flatMap((sensor) => sensor.gaps ?? []);
    } catch {
      return null;
    }
  }

  async execute(
    input: TrySetupInput,
  ): Promise<SetupRunOutcome<TryResultEvent>> {
    const ports = this.ports;

    const { root, changes, onEvent } = input;
    const stop = input.stop ?? new NoStop();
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

    const undo = async () => {
      snapshots.restore(snapshot);
      await runner.undoChanges(completed, (index, note) =>
        onEvent({ event: "change", index, state: "undone", output: note }),
      );
    };

    const finish = (ok: boolean) => {
      const result: TryResultEvent = { event: "result", ok };

      onEvent(result);

      return { status: "finished" as const, ok, result };
    };

    try {
      onEvent({ event: "start", total: changes.length });

      for (const [index, change] of changes.entries()) {
        onEvent({ event: "change", index, state: "running", output: "" });

        const ran = await runner.runChange(
          change,
          () => stop.requested(),
          (running) => {
            current = running;
          },
        );

        if (!ran.ok) {
          onEvent({
            event: "change",
            index,
            state: "failed",
            output: ran.output,
          });
          await undo();

          return finish(false);
        }

        completed.push({ change, index });
        onEvent({ event: "change", index, state: "done", output: ran.output });
      }

      const names = changes
        .filter((change) => change.id.startsWith("tests-"))
        .map((change) => change.id.slice("tests-".length));
      const running = ports.programs.start(
        "recognizer",
        ["sensors", "check", "--run", "--json"],
        { cwd: root.value },
      );

      current = running;

      const check = await running.result;

      current = null;

      if (stop.requested() || check.stopped === true) {
        await undo();

        return finish(false);
      }

      const gaps = check.started ? this.gapsOf(check.stdout) : null;
      let ok = check.started && gaps !== null && check.status === 0;

      for (const name of names) {
        const own =
          gaps === null
            ? ["the readiness check gave no answer"]
            : [
                ...new Set(
                  gaps
                    .filter((gap) => gap.suite === name)
                    .map((gap) => gap.line),
                ),
              ];

        if (own.length > 0) {
          ok = false;
        }

        const output =
          gaps === null
            ? []
            : [
                ...new Set(
                  gaps
                    .filter((gap) => gap.suite === name)
                    .flatMap((gap) =>
                      gap.output === undefined || gap.output === ""
                        ? []
                        : [gap.output],
                    ),
                ),
              ];

        onEvent({
          event: "runner",
          name,
          ready: own.length === 0,
          detail: own.join(" "),
          output: output.join("\n\n"),
        });
      }

      await undo();

      return finish(ok);
    } finally {
      stop.settled();
    }
  }
}
