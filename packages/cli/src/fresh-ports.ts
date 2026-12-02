import type { FreshPorts } from "@recognizer/core";
import { BaselineAdapter } from "./adapters/filesystem/baseline-adapter.js";
import type { Io } from "./cli.js";
import type { ConfigRead } from "./config-parse.js";
import { syncScanPorts } from "./scan-container.js";
import { printEvent } from "./scan-wire.js";

export class FreshPortsWiring {
  constructor(private readonly io: Io) {}

  ports(read: ConfigRead, baselineFile: string | null = null): FreshPorts {
    const quiet: Io = { ...this.io, stdout: this.io.stderr };

    return {
      ...syncScanPorts(quiet, read),
      baselines: new BaselineAdapter(this.io, baselineFile),
      onScanEvent: (event) => printEvent(event, false, quiet),
    };
  }
}
