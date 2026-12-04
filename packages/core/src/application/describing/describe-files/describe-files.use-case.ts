import type { Confirm } from "../../../domain/describing/confirm.port.js";
import { DescribeBatch } from "../../../domain/describing/describe-batch.entity.js";
import { DescribePlan } from "../../../domain/describing/describe-plan.value-object.js";
import { DescribePrices } from "../../../domain/describing/describe-prices.value-object.js";
import type { DescribeSubject } from "../../../domain/describing/describe-subject.value-object.js";
import type {
  CallResult,
  DescribeFilesInput,
  Describer,
  DescribeSession,
  RunningCall,
} from "../../../domain/describing/describer.port.js";
import type { Responsibilities } from "../../../domain/describing/responsibilities.entity.js";
import type { ResponsibilitiesRepository } from "../../../domain/describing/responsibilities.repository.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import { Invocation } from "../../../domain/run/invocation.value-object.js";
import type {
  DescribeLog,
  RunLogRepository,
} from "../../../domain/run/run-log.repository.js";
import type {
  DescribeProjection,
  DescribeResult,
} from "../../../domain/run/scan-event.event.js";
import type { Clock } from "../../../domain/shared/clock.port.js";
import type { RunEntry } from "../../../domain/shared/run-entry.value-object.js";
import type { DescribeFiles } from "./describe-files.port.js";

export interface DescribeFilesPorts {
  readonly describer: Describer;
  readonly responsibilities: ResponsibilitiesRepository;
  readonly clock: Clock;
  readonly confirm: Confirm;
  readonly runLog: RunLogRepository;
}

interface DescribeHeld {
  batch: DescribeBatch;
  lines: Responsibilities;
}

interface DescribeCall {
  readonly subject: DescribeSubject;
  readonly command: string[];
  readonly durationMs: number;
  readonly result: CallResult;
}

export class DescribeFilesUseCase implements DescribeFiles {
  constructor(private readonly ports: DescribeFilesPorts) {}

  async describe(input: DescribeFilesInput): Promise<DescribeResult> {
    const { describer, responsibilities, clock, runLog } = this.ports;
    const { root, watcher } = input;
    const unset = input.describer.unsetProblem(input.values);

    if (unset !== null) {
      throw new InvalidRequest([unset]);
    }

    const startedAt = clock.now();
    const lines = responsibilities.read(root);
    const plan = DescribePlan.of(input.repository, input.selection);

    for (const id of plan.skipped()) {
      watcher.say("stderr", `skipped: no such file ${id}\n`);
    }

    const session = describer.open(root, (stream, text) =>
      watcher.say(stream, text),
    );
    const logs: DescribeLog[] = [];
    let held: DescribeHeld | null = null;

    try {
      const subjects = plan.subjects(
        (path) => session.readSource(path),
        lines,
        input.describer,
      );
      const candidates = plan.candidates(subjects);
      const projection = new DescribePrices(input.prices).project(
        plan
          .priced(candidates)
          .map((subject) => describer.requestDocument(plan.requestOf(subject))),
        input.values,
      );

      watcher.projected(projection);

      const approved = await this.approved(input, projection);
      const opened = DescribeBatch.of(
        approved ? candidates : [],
        input.concurrentRuns,
        input.describer,
      );
      const current: DescribeHeld = { batch: opened, lines };

      held = current;

      if (input.record !== null && opened.total > 0) {
        logs.push(
          runLog.openDescribe(
            root,
            startedAt,
            input.record.by,
            Invocation.of(input.record.invocation),
          ),
        );
      }

      watcher.started(opened.total);

      await this.run(input, plan, current, session, logs);

      const pruned = plan.pruned(current.lines);

      current.lines = pruned.reduce(
        (kept, id) => kept.without(id),
        current.lines,
      );

      if (pruned.length > 0) {
        responsibilities.write(root, current.lines);
      }

      const { batch } = current;
      const result = batch.result(batch.current(subjects), pruned);

      for (const log of logs) {
        if (result.stopped?.cause === "limit") {
          log.stop(batch.entries());
        } else {
          log.finish(batch.entries());
        }
      }

      return result;
    } catch (error) {
      try {
        for (const log of logs) {
          log.finish(held?.batch.entries() ?? [], true);
        }
      } catch {
        throw error;
      }

      throw error;
    } finally {
      session.close();
    }
  }

  private async approved(
    input: DescribeFilesInput,
    projection: DescribeProjection,
  ): Promise<boolean> {
    if (!input.spendLimit.needsConfirming(projection)) {
      return true;
    }

    await input.watcher.asking(projection);

    const answer = await this.ports.confirm.ask(input.lock);

    input.watcher.answered(answer);

    return answer;
  }

  private async run(
    input: DescribeFilesInput,
    plan: DescribePlan,
    held: DescribeHeld,
    session: DescribeSession,
    logs: DescribeLog[],
  ): Promise<void> {
    const running = new Set<RunningCall>();
    const report = (entry: RunEntry) => {
      for (const log of logs) {
        log.update(held.batch.entries());
      }

      input.watcher.entry(entry);
    };

    const lane = async () => {
      for (
        let turn = held.batch.next();
        turn !== null;
        turn = held.batch.next()
      ) {
        const { index, subject } = turn;

        held.batch = turn.batch;

        if (subject.hash === null) {
          input.watcher.say(
            "stderr",
            `failed ${subject.id}: ${DescribeBatch.UNREADABLE}\n`,
          );

          const unreadable = held.batch.unreadable(subject);

          held.batch = unreadable.batch;
          report(unreadable.entry);

          continue;
        }

        await this.launch(input, plan, session, running, [index, subject]).then(
          (call) => this.fold(input, held, running, report, call),
        );
      }
    };

    await Promise.all(Array.from({ length: held.batch.lanes() }, lane));
  }

  private async launch(
    input: DescribeFilesInput,
    plan: DescribePlan,
    session: DescribeSession,
    running: Set<RunningCall>,
    [index, subject]: [number, DescribeSubject],
  ): Promise<DescribeCall> {
    const { describer, clock } = this.ports;
    const requestFile = session.writeRequest(
      index,
      describer.requestDocument(plan.requestOf(subject)),
    );
    const command = input.describer.filled(
      input.root,
      subject.id,
      requestFile,
      input.values,
    );
    const began = clock.awake();
    const call = session.start(command, (name, event) =>
      input.watcher.event(name, event),
    );

    running.add(call);

    const result = await call.result;

    running.delete(call);

    return { subject, command, durationMs: clock.awake() - began, result };
  }

  private fold(
    input: DescribeFilesInput,
    held: DescribeHeld,
    running: Set<RunningCall>,
    report: (entry: RunEntry) => void,
    { subject, command, durationMs, result }: DescribeCall,
  ): void {
    const { batch, settlement } = held.batch.settle(
      subject,
      command,
      durationMs,
      result,
    );

    held.batch = batch;

    if (settlement.kind === "ignored") {
      return;
    }

    if (settlement.kind === "described") {
      held.lines = held.lines.with(subject.id, settlement.responsibility);
      this.ports.responsibilities.write(input.root, held.lines);
    } else {
      input.watcher.say(
        "stderr",
        `failed ${subject.id}: ${settlement.reason}\n`,
      );

      if (settlement.stopsRun) {
        for (const other of running) {
          other.kill();
        }
      }
    }

    report(settlement.entry);
  }
}
