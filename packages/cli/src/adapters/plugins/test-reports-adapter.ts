import type {
  InstalledPlugin,
  InstalledScannerReads,
  PluginFacts,
  RepositoryRoot,
  TestReports,
  TestReportsRead,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import validate from "../../generated/tests-answer-validator.js";
import { manifestPorts } from "../../manifest-ports.js";
import { InstalledScannerManifests } from "./installed-scanners.js";

export const TESTS_REPORT_TIMEOUT_MS = 120_000;

export class TestReportsAdapter implements TestReports {
  constructor(
    private readonly io: Io,
    private readonly timeoutMs: number = TESTS_REPORT_TIMEOUT_MS,
  ) {}

  installedReads(): InstalledScannerReads {
    return new InstalledScannerManifests(this.io).installedReads();
  }

  pluginFacts(): PluginFacts {
    return manifestPorts(this.io).validators.facts;
  }

  entries(
    root: RepositoryRoot,
    scanners: readonly InstalledPlugin[],
  ): TestReportsRead {
    const ports = manifestPorts(this.io);
    const merged = new Map<string, string>();

    for (const plugin of scanners) {
      const run = ports.programs.run(plugin.command, ["tests", root.value], {
        timeoutMs: this.timeoutMs,
      });

      if (!run.started || run.timedOut || run.status !== 0) {
        return {
          kind: "failed",
          reason: `${plugin.name} did not answer its tests report`,
        };
      }

      const read = this.reportOf(plugin, run.stdout);

      if (read.kind === "failed") {
        return read;
      }

      for (const [key, hash] of read.entries) {
        merged.set(key, hash);
      }
    }

    return { kind: "reported", entries: merged };
  }

  private reportOf(plugin: InstalledPlugin, text: string): TestReportsRead {
    let value: unknown;

    try {
      value = JSON.parse(text);
    } catch (error) {
      return {
        kind: "failed",
        reason: `${plugin.name} answered a tests report that is not JSON: ${(error as Error).message}`,
      };
    }

    if (!validate(value)) {
      return {
        kind: "failed",
        reason: `${plugin.name} answered a tests report that does not match its schema`,
      };
    }

    return {
      kind: "reported",
      entries: new Map(
        Object.entries((value as { entries: Record<string, string> }).entries),
      ),
    };
  }
}
