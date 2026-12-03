import type {
  RepositoryRoot,
  TestReports,
  TestReportsRead,
} from "../../src/index.js";

export class FakeTestReports implements TestReports {
  reported: Map<string, string> | null = new Map();
  calls: string[] = [];

  entries(root: RepositoryRoot): TestReportsRead {
    this.calls.push(root.value);

    return this.reported === null
      ? { kind: "failed", reason: "the test report failed" }
      : { kind: "reported", entries: new Map(this.reported) };
  }
}
