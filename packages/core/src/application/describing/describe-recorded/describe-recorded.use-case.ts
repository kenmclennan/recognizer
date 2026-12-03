import type { DescribeRecordedRequest } from "../../../domain/describing/describe-files.value-object.js";
import { Invocation } from "../../../domain/run/invocation.value-object.js";
import type {
  DescribeLog,
  RunLogRepository,
} from "../../../domain/run/run-log.repository.js";
import type { DescribeResult } from "../../../domain/run/scan-event.event.js";
import type { RunEntry } from "../../../domain/shared/run-entry.value-object.js";
import {
  type DescribeModulesPorts,
  DescribeModulesService,
} from "../services/describe-modules.service.js";
import type { DescribeRecorded } from "./describe-recorded.port.js";

export class DescribeRecordedUseCase implements DescribeRecorded {
  private readonly modules: DescribeModulesService;

  constructor(
    private readonly ports: DescribeModulesPorts & { runLog: RunLogRepository },
  ) {
    this.modules = new DescribeModulesService(ports);
  }

  async describe(request: DescribeRecordedRequest): Promise<DescribeResult> {
    const startedAt = this.ports.clock.now();
    const recorded: RunEntry[] = [];
    let log: DescribeLog | null = null;

    let result: DescribeResult;

    try {
      result = await this.modules.describe({
        ...request,
        onStart: (total) => {
          if (total > 0) {
            log = this.ports.runLog.openDescribe(
              request.root,
              startedAt,
              request.by,
              Invocation.of(request.invocation),
            );
          }

          request.onStart?.(total);
        },
        onEntry: (entry) => {
          recorded.push(entry);
          (log as DescribeLog | null)?.update(recorded);
          request.onEntry?.(entry);
        },
      });
    } catch (error) {
      try {
        (log as DescribeLog | null)?.finish(recorded, true);
      } catch {
        throw error;
      }

      throw error;
    }

    if (result.stopped?.cause === "limit") {
      (log as DescribeLog | null)?.stop(recorded);
    } else {
      (log as DescribeLog | null)?.finish(recorded);
    }

    return result;
  }
}
