import {
  type HistoricalPorts,
  type HistoricalScan,
  type HistoricalScanOutcome,
  type HistoricalScanRequest,
  LimiterService,
  MemoisedComparisonsService,
} from "@recognizer/core";
import { FakeClock } from "../../../core/test/fakes/fake-clock.js";
import { FakeGit } from "../../../core/test/fakes/fake-git.js";
import { FakeScanCache } from "../../../core/test/fakes/fake-scan-cache.js";
import { FakeScratch } from "../../../core/test/fakes/fake-scratch.js";
import { GitHistoricalScanAdapter } from "../../src/adapters/git/git-historical-scan-adapter.js";

export class ScriptedScan implements HistoricalScan {
  readonly requests: HistoricalScanRequest[] = [];
  outcome: HistoricalScanOutcome = { status: "finished" };
  stderr: string[] = [];
  throws = false;
  active = 0;
  peak = 0;

  start(request: HistoricalScanRequest) {
    this.requests.push(request);

    if (this.throws) {
      throw new Error("the scan could not start");
    }

    this.active += 1;
    this.peak = Math.max(this.peak, this.active);

    const stderr = this.stderr;
    const events = (async function* () {
      for (const text of stderr) {
        yield {
          type: "notice" as const,
          stream: "stderr" as const,
          text,
          humanOnly: false,
        };
      }
    })();
    const outcome = new Promise<HistoricalScanOutcome>((resolve) =>
      setTimeout(() => {
        this.active -= 1;
        resolve(this.outcome);
      }, 0),
    );

    return { events, outcome };
  }
}

export class HistoryWorld {
  readonly git = new FakeGit("c0ffee");
  readonly scratch = new FakeScratch();
  readonly scan = new ScriptedScan();
  readonly cache = new FakeScanCache();
  readonly clock = new FakeClock();
  private readonly limiter = new LimiterService(3);
  private readonly comparisons = new MemoisedComparisonsService(this.clock);

  constructor() {
    this.cache.fallback = [{ file: "scan.typescript.json", text: "{}" }];
  }

  get ports(): HistoricalPorts {
    return {
      git: this.git,
      scans: new GitHistoricalScanAdapter(
        this.git,
        this.scratch,
        this.scan,
        this.cache,
        this.limiter,
      ),
      comparisons: this.comparisons,
    };
  }
}
