import type { Forge, ForgeResult, RepositoryRoot } from "../../src/index.js";

export class FakeForge implements Forge {
  readonly calls: {
    root: string;
    args: readonly string[];
    timeoutMs: number;
  }[] = [];
  result: ForgeResult = { started: true, status: 0, document: [], stderr: "" };

  async run(
    repository: RepositoryRoot,
    args: readonly string[],
    timeoutMs: number,
  ): Promise<ForgeResult> {
    this.calls.push({ root: repository.value, args, timeoutMs });

    return this.result;
  }
}
