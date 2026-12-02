export interface SetupProgramRun {
  readonly started: boolean;
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly stopped?: boolean;
}

export interface SetupProgramStart {
  readonly cwd?: string;
}

export interface RunningSetupProgram {
  readonly result: Promise<SetupProgramRun>;
  kill(signal?: "SIGTERM" | "SIGKILL"): void;
}

export interface SetupPrograms {
  start(
    program: string,
    args: string[],
    options?: SetupProgramStart,
  ): RunningSetupProgram;
}
