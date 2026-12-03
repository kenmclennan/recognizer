import type { Confirm } from "../../../domain/describing/confirm.port.js";
import type {
  DescribeFilesInput,
  DescribeOutcome,
} from "../../../domain/describing/describe-files.value-object.js";
import type { DescriberRef } from "../../../domain/describing/describer-ref.value-object.js";
import type {
  DescribeProjection,
  DescribeResult,
} from "../../../domain/run/scan-event.event.js";
import {
  type DescribeModulesPorts,
  DescribeModulesService,
} from "../services/describe-modules.service.js";
import type { DescribeFiles } from "./describe-files.port.js";

export class DescribeFilesUseCase implements DescribeFiles {
  private readonly modules: DescribeModulesService;

  constructor(
    private readonly ports: DescribeModulesPorts & { confirm: Confirm },
  ) {
    this.modules = new DescribeModulesService(ports);
  }

  async describe(input: DescribeFilesInput): Promise<DescribeOutcome> {
    const { confirm, clock } = this.ports;
    const { root, repository, lock, sink, recorder, settings } = input;
    const phase = recorder.start("describe");
    let describeFrom = clock.awake();

    for (const language of input.missing) {
      sink.say("stderr", `skipped: no scan for ${language}\n`);
      recorder.skip("describe", `no scan for ${language}`);
    }

    const limit = input.confirmAbove;
    const result: DescribeResult = await this.modules.describe({
      root,
      repository,
      describer: input.located.describer as DescriberRef,
      values: settings.values,
      concurrentRuns: settings.concurrentRuns,
      ...(settings.prices === undefined ? {} : { prices: settings.prices }),
      selection: {
        kind: input.selection,
        ...(input.within === undefined ? {} : { within: input.within }),
      },
      ...(limit === undefined
        ? {}
        : {
            confirm: async (projection: DescribeProjection) => {
              if (
                projection.modules === 0 ||
                (projection.cost_usd !== null && projection.cost_usd <= limit)
              ) {
                return true;
              }

              sink.emit({ type: "confirmation-asked", projection });

              await sink.flush();

              const describe = await confirm.ask(lock);

              if (lock !== null) {
                sink.emit({ type: "confirmation-answered", describe });
              }

              describeFrom = clock.awake();

              return describe;
            },
          }),
      onProjection: (projection) => {
        sink.emit({ type: "projection", projection });
      },
      onStart: (total) => {
        sink.emit({ type: "phase", phase: "describe", detail: { total } });
      },
      onEvent: (name, data) => {
        sink.emit({ type: "plugin", phase: "describe", name, data });
      },
      onEntry: (entry) => {
        recorder.entry(phase, entry);
      },
      say: sink.say,
    });

    if (sink.stopped) {
      return { halted: true };
    }

    recorder.timed(phase, clock.awake() - describeFrom);

    const stop = result.stopped;

    if (stop !== null) {
      sink.emit({ type: "describing-stopped", stop });
    }

    sink.emit({ type: "describing-finished", result });

    return {
      halted: false,
      failed: stop !== null,
      limited: stop?.cause === "limit",
    };
  }
}
