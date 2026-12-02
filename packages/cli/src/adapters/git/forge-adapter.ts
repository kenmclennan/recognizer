import type { Forge, ForgeResult, RepositoryRoot } from "@recognizer/core";
import type { Io } from "../../cli.js";

export class ForgeAdapter implements Forge {
  constructor(private readonly io: Io) {}

  async run(
    root: RepositoryRoot,
    args: readonly string[],
    timeoutMs: number,
  ): Promise<ForgeResult> {
    const result = await this.io.runAsync("gh", [...args], {
      cwd: root.value,
      timeoutMs,
    }).result;

    return {
      started: result.started,
      status: result.status,
      document: result.status === 0 ? this.documentOf(result.stdout) : null,
      stderr: result.stderr,
      timedOut: result.timedOut === true,
    };
  }

  private documentOf(stdout: string): unknown {
    try {
      return JSON.parse(stdout);
    } catch {
      return undefined;
    }
  }
}
