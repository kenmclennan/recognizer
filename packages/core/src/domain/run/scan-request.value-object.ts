import { PluginName } from "../shared/plugin-name.value-object.js";

export { InvalidRequest } from "../invalid-request.js";

import type { SensorRequest } from "../sensing/sensor-selector.domain-service.js";
import type { ScopeFile } from "../sensing/sensors.port.js";

export type ScanMode = "incremental" | "full";

export type DescribeIntent = false | "stale" | "all";

export interface ScanRequest {
  readonly repository: string;
  readonly mode: ScanMode;
  readonly sensors: null | "all" | readonly SensorRequest[];
  readonly describe: DescribeIntent;
  readonly confirmAbove?: number;
  readonly modules?: ScopeFile;
  readonly by?: string;
  readonly ignoreRetiredConfig: boolean;
  readonly suitesFile?: string;
  readonly invocation: readonly string[];
}

const NAME_LIMIT = 200;

export class ScanRequests {
  private constructor(private readonly request: ScanRequest) {}

  static of(request: ScanRequest): ScanRequests {
    return new ScanRequests(request);
  }

  faults(): string[] {
    const { request } = this;
    const faults: string[] = [];
    const names = request.modules?.names;

    if (names !== undefined) {
      if (names.length === 0) {
        faults.push("the file scope is empty");
      } else if (names.some((id) => id === "")) {
        faults.push("a file id in the scope is empty");
      } else if (names.some((id) => id.includes("\0"))) {
        faults.push("a file id in the scope holds a NUL");
      }
    }

    if (request.sensors !== null && request.sensors !== "all") {
      const unfit = request.sensors.find(
        (one) => PluginName.parse(one.name) === null,
      );

      if (unfit !== undefined) {
        faults.push(`${unfit.name} is not a sensor name`);
      }

      for (const one of request.sensors) {
        if (one.suites === undefined) {
          continue;
        }

        if (one.suites.length === 0) {
          faults.push("a sensor's suite list is empty");
        } else if (
          one.suites.some(
            (name) =>
              name === "" ||
              [...name].length > NAME_LIMIT ||
              name.includes("\0"),
          )
        ) {
          faults.push(
            "a suite name is empty, over 200 characters or holds a NUL",
          );
        }
      }
    }

    return faults;
  }
}
