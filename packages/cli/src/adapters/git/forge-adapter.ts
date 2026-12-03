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

    const answer = {
      started: result.started,
      status: result.status,
      stderr: result.stderr,
      timedOut: result.timedOut === true,
    };

    if (result.status !== 0) {
      return { ...answer, document: null };
    }

    try {
      return { ...answer, document: JSON.parse(result.stdout) };
    } catch (error) {
      return {
        ...answer,
        document: null,
        unparseable: (error as Error).message,
      };
    }
  }
}
