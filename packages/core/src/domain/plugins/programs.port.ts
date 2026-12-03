export interface ProgramRun {
  readonly started: boolean;
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut?: boolean;
  readonly stopped?: boolean;
}

export interface ProgramRunOptions {
  readonly cwd?: string;
  readonly timeoutMs?: number;
  readonly env?: Readonly<Record<string, string>>;
}

export interface ProgramStartOptions {
  readonly cwd?: string;
  readonly onStderrLine?: (line: string) => void;
}

export interface RunningProgram {
  readonly result: Promise<ProgramRun>;
  kill(signal?: "SIGTERM" | "SIGKILL"): void;
}

export interface ProgramOnPath {
  readonly name: string;
  readonly directory: string;
}

export interface Programs {
  find(name: string): string | null;
  listOnPath(prefixes: readonly string[]): ProgramOnPath[];
  unreadableOnPath(): string[];
  run(program: string, args: string[], options?: ProgramRunOptions): ProgramRun;
  start(
    program: string,
    args: string[],
    options: ProgramStartOptions,
  ): RunningProgram;
  after(ms: number, run: () => void): () => void;
}
