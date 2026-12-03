import {
  MANIFEST_TIMEOUT_MS,
  type PluginCommands,
  type ProgramRun,
  type ProgramRunOptions,
  type ProgramStartOptions,
  type RunningProgram,
} from "../../src/index.js";
import type { FakePrograms } from "./fake-programs.js";

export class FakePluginCommands implements PluginCommands {
  constructor(private readonly programs: FakePrograms) {}

  manifest(words: readonly string[], cwd?: string): ProgramRun {
    return this.runWords(words, {
      timeoutMs: MANIFEST_TIMEOUT_MS,
      ...(cwd === undefined ? {} : { cwd }),
    });
  }

  check(words: readonly string[], options: ProgramRunOptions): ProgramRun {
    return this.runWords(words, options);
  }

  guide(words: readonly string[], cwd: string): ProgramRun {
    return this.runWords(words, { cwd });
  }

  invoke(words: readonly string[], options: ProgramRunOptions): ProgramRun {
    return this.runWords(words, options);
  }

  launch(
    words: readonly string[],
    options: ProgramStartOptions,
  ): RunningProgram {
    const [program, ...args] = words as [string, ...string[]];

    return this.programs.start(program, args, options);
  }

  after(ms: number, then: () => void): () => void {
    return this.programs.after(ms, then);
  }

  private runWords(
    words: readonly string[],
    options: ProgramRunOptions,
  ): ProgramRun {
    const [program, ...args] = words as [string, ...string[]];

    return this.programs.run(program, args, options);
  }
}
