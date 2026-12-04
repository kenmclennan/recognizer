import {
  type InstalledPlugin,
  InstalledScannerReads,
  type PluginFacts,
  type RepositoryRoot,
  type TestReports,
  type TestReportsRead,
} from "../../src/index.js";

export class FakeTestReports implements TestReports {
  reported: Map<string, string> | null = new Map();
  calls: string[] = [];
  asked: string[][] = [];

  installedReads(): InstalledScannerReads {
    return InstalledScannerReads.read([], () => ({
      ok: false,
      reason: "no scanner is installed",
    }));
  }

  pluginFacts(): PluginFacts {
    return {
      protocol: 7,
      scanSchemaVersion: 1,
      scanBreakingVersions: [],
      findingsVersion: 1,
    };
  }

  entries(
    root: RepositoryRoot,
    scanners: readonly InstalledPlugin[],
  ): TestReportsRead {
    this.calls.push(root.value);
    this.asked.push(scanners.map((scanner) => scanner.name));

    return this.reported === null
      ? { kind: "failed", reason: "the test report failed" }
      : { kind: "reported", entries: new Map(this.reported) };
  }
}
