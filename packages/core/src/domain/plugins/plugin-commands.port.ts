import type {
  ProgramRun,
  ProgramRunOptions,
  ProgramStartOptions,
  RunningProgram,
} from "./programs.port.js";

export interface PluginCommands {
  manifest(words: readonly string[], cwd?: string): ProgramRun;
  check(words: readonly string[], options: ProgramRunOptions): ProgramRun;
  guide(words: readonly string[], cwd: string): ProgramRun;
  invoke(words: readonly string[], options: ProgramRunOptions): ProgramRun;
  launch(
    words: readonly string[],
    options: ProgramStartOptions,
  ): RunningProgram;
  after(ms: number, then: () => void): () => void;
}
