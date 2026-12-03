import {
  type CommitId,
  type Git,
  type HistoricalScan,
  type HistoricalScanOutcome,
  type HistoricalScanRepository,
  type LimiterService,
  RepositoryRoot,
  type ScanCacheRepository,
  type ScansAt,
  type Scratch,
} from "@recognizer/core";

export class GitHistoricalScanAdapter implements HistoricalScanRepository {
  constructor(
    private readonly git: Pick<Git, "archive">,
    private readonly scratch: Scratch,
    private readonly scan: HistoricalScan,
    private readonly cache: ScanCacheRepository,
    private readonly limiter: LimiterService,
  ) {}

  async scansAt(
    root: RepositoryRoot,
    commit: CommitId,
    paths: readonly string[],
  ): Promise<ScansAt> {
    const folder = this.scratch.create();

    if (folder === null) {
      return { ok: false, reason: "could not make a scratch folder" };
    }

    try {
      if (!(await this.git.archive(root, commit, paths, folder))) {
        return {
          ok: false,
          reason: `git could not extract ${commit.short()}`,
        };
      }

      const { outcome, stderr } = await this.limiter.run(() =>
        this.runScan(folder),
      );

      const read =
        outcome.status === "finished" ||
        (outcome.status === "failed" && outcome.reason === "phases");

      if (read) {
        const scans = this.cache.read(RepositoryRoot.of(folder));

        if (scans.length > 0) {
          return { ok: true, scans };
        }

        if (outcome.status === "finished") {
          return {
            ok: false,
            reason: `the scan found no modules at ${commit.short()}`,
          };
        }
      }

      return { ok: false, reason: this.failureLine(outcome, stderr) };
    } finally {
      this.scratch.remove(folder);
    }
  }

  private async runScan(
    folder: string,
  ): Promise<{ outcome: HistoricalScanOutcome; stderr: string }> {
    const running = this.scan.start({
      repository: RepositoryRoot.of(folder),
      mode: "incremental",
      sensors: null,
      describe: false,
      ignoreRetiredConfig: true,
      invocation: [folder, "--ignore-retired-config"],
    });
    let stderr = "";

    try {
      for await (const event of running.events) {
        if (event.type === "notice" && event.stream === "stderr") {
          stderr += `${event.text}\n`;
        }
      }
    } catch {}

    return { outcome: await running.outcome, stderr };
  }

  private failureLine(outcome: HistoricalScanOutcome, stderr: string): string {
    const first =
      stderr
        .split("\n")
        .map((line) => line.trim())
        .find((line) => line !== "") ?? "";

    if (first !== "") {
      return first;
    }

    if (outcome.status === "failed" && outcome.reason === "invalid-request") {
      return outcome.messages[0] ?? "recognizer exited 2";
    }

    if (outcome.status === "failed" && outcome.reason === "crashed") {
      return (
        (outcome.error as { message?: string } | null)?.message ??
        "recognizer exited 1"
      );
    }

    if (outcome.status === "refused" && outcome.reason === "preflight") {
      return outcome.gaps[0]?.line ?? "recognizer exited 4";
    }

    if (outcome.status === "refused") {
      return "recognizer exited 5";
    }

    return outcome.status === "stopped"
      ? "recognizer exited 143"
      : "recognizer exited 1";
  }
}
