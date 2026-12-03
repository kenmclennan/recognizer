import type { DescribeModulesRequest } from "../../../domain/describing/describe-files.value-object.js";
import { DescribePrices } from "../../../domain/describing/describe-prices.value-object.js";
import { DescribeRequest } from "../../../domain/describing/describe-request.value-object.js";
import {
  DescribeRun,
  LIMIT_STATUS,
} from "../../../domain/describing/describe-run.value-object.js";
import { DescribeSubject } from "../../../domain/describing/describe-subject.value-object.js";
import type {
  CallResult,
  Describer,
  RunningCall,
} from "../../../domain/describing/describer.port.js";
import type { ResponsibilitiesRepository } from "../../../domain/describing/responsibilities.repository.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import { Neighbours } from "../../../domain/neighbours.js";
import { TimedEntry } from "../../../domain/run/run-record.value-object.js";
import type { DescribeResult } from "../../../domain/run/scan-event.event.js";
import type { Clock } from "../../../domain/shared/clock.port.js";

export interface DescribeModulesPorts {
  readonly describer: Describer;
  readonly responsibilities: ResponsibilitiesRepository;
  readonly clock: Clock;
}

type Readable = DescribeSubject & { hash: string };

export class DescribeModulesService {
  constructor(private readonly ports: DescribeModulesPorts) {}

  async describe(request: DescribeModulesRequest): Promise<DescribeResult> {
    const { describer, responsibilities, clock } = this.ports;
    const { root, repository, selection, say } = request;
    const unset = request.describer.unsetProblem(request.values);

    if (unset !== null) {
      throw new InvalidRequest([unset]);
    }

    const lines = responsibilities.read(root);
    const modules = Neighbours.moduleNames(repository);

    if (selection.kind === "names") {
      DescribeSubject.requireKnown(repository, selection.names);
    }

    const within = selection.kind === "names" ? undefined : selection.within;

    for (const id of within ?? []) {
      if (!modules.includes(id)) {
        say("stderr", `skipped: no such file ${id}\n`);
      }
    }

    const session = describer.open(root, say);

    try {
      const subjects = modules
        .slice()
        .sort()
        .filter((id) => within === undefined || within.includes(id))
        .map((id) =>
          DescribeSubject.of(
            (path) => session.readSource(path),
            repository,
            id,
            lines,
            request.describer,
          ),
        );
      const candidates = subjects.filter((subject) => {
        if (selection.kind === "all") {
          return true;
        }

        if (selection.kind === "names") {
          return selection.names.includes(subject.id);
        }

        return subject.needsDescribing();
      });
      const requestOf = (subject: DescribeSubject) =>
        DescribeRequest.of(
          repository,
          modules,
          subject.id,
          subject.files,
          subject.source,
        );

      const projection = new DescribePrices(request.prices).project(
        candidates
          .filter((subject) => subject.hash !== null)
          .map((subject) => describer.requestDocument(requestOf(subject))),
        request.values,
      );

      request.onProjection?.(projection);

      const approved =
        request.confirm === undefined || (await request.confirm(projection));
      const selected = approved ? candidates : [];

      request.onStart?.(selected.length);

      const described: string[] = [];
      const failed: { module: string; reason: string }[] = [];
      let run = new DescribeRun(request.concurrentRuns);
      const running = new Set<RunningCall>();

      const fail = (module: string, reason: string) => {
        failed.push({ module, reason });
        say("stderr", `failed ${module}: ${reason}\n`);
      };

      const complete = (
        subject: Readable,
        filled: string[],
        began: number,
        result: CallResult,
      ) => {
        const reason = this.failureReason(result, filled[0] as string);

        if (run.stopped !== null && reason !== null) {
          return;
        }

        if (reason === null) {
          run = run.succeeded();
          lines.set(subject.id, {
            line: result.stdout.trim(),
            sourceHash: subject.hash,
            describer: request.describer.command,
            version: request.describer.version,
          });
          responsibilities.write(root, lines);
          described.push(subject.id);
        } else {
          fail(subject.id, reason);

          const limit = result.started && result.status === LIMIT_STATUS;

          run = run.failed(subject.id, reason, limit);

          if (run.stopped !== null) {
            for (const other of running) {
              other.kill();
            }
          }
        }

        request.onEntry?.(
          TimedEntry.of(subject.id, {
            command: filled,
            status: result.started ? result.status : null,
            stderr: result.stderr,
            duration_ms: clock.awake() - began,
            ...(reason === null ? {} : { reason }),
          }).entry(),
        );
      };

      const launch = (subject: Readable, index: number) => {
        const requestFile = session.writeRequest(
          index,
          describer.requestDocument(requestOf(subject)),
        );
        const filled = request.describer.filled(
          root,
          subject.id,
          requestFile,
          request.values,
        );
        const began = clock.awake();
        const call = session.start(filled, (name, event) =>
          request.onEvent?.(name, event),
        );

        running.add(call);

        return call.result.then((result) => {
          running.delete(call);
          complete(subject, filled, began, result);
        });
      };

      const queue = selected.entries();
      const lanes = Array.from(
        {
          length: Math.max(
            1,
            Math.min(request.concurrentRuns, selected.length),
          ),
        },
        async () => {
          for (const [index, subject] of queue) {
            if (run.stopped !== null) {
              return;
            }

            if (subject.hash === null) {
              fail(subject.id, "source could not be read");
              request.onEntry?.(
                TimedEntry.of(subject.id, {
                  command: [],
                  status: null,
                  stderr: "",
                  duration_ms: 0,
                  reason: "source could not be read",
                }).entry(),
              );

              continue;
            }

            await launch(subject as Readable, index);
          }
        },
      );

      await Promise.all(lanes);

      described.sort();
      failed.sort((left, right) =>
        left.module < right.module ? -1 : left.module > right.module ? 1 : 0,
      );

      const pruned = lines.ids().filter((id) => !modules.includes(id));

      for (const id of pruned) {
        lines.remove(id);
      }

      if (pruned.length > 0) {
        responsibilities.write(root, lines);
      }

      const selectedIds = new Set(selected.map((subject) => subject.id));
      const current = subjects.filter(
        (subject) =>
          !selectedIds.has(subject.id) && subject.status.status === "current",
      ).length;
      const stopped = run.close(
        described,
        selected.map((subject) => subject.id),
        failed.map((one) => one.module),
      );

      return { described, failed, current, pruned, stopped };
    } finally {
      session.close();
    }
  }

  private failureReason(result: CallResult, program: string): string | null {
    const stderr = result.stderr.trim();

    if (!result.started) {
      return stderr !== "" ? stderr : `describer did not start: ${program}`;
    }

    if (result.status !== 0) {
      return stderr !== ""
        ? stderr
        : `describer exited with status ${result.status}`;
    }

    const output = result.stdout.trim();

    if (output === "") {
      return stderr !== "" ? stderr : "describer printed nothing";
    }

    if (/[\r\n]/.test(output)) {
      return "describer printed more than one line";
    }

    return null;
  }
}
