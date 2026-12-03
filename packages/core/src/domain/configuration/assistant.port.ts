export interface AssistantAllow {
  readonly readsRepository: boolean;
  readonly commands: { command: string; anyArguments: boolean }[];
}

export interface AssistantAnswer {
  readonly structured: unknown | null;
  readonly costUsd: number | null;
  readonly durationMs: number | null;
  readonly isError: boolean;
  readonly subtype: string | null;
  readonly text: string | null;
  readonly denials: number;
}

export interface AssistantResult {
  readonly answer: AssistantAnswer | null;
  readonly exit: number | null;
  readonly stderr: string;
  readonly started: boolean;
}

export interface AssistantRequest {
  readonly root: string;
  readonly model: string;
  readonly prompt: string;
  readonly schema: string;
  readonly allow: AssistantAllow;
  readonly environment?: Readonly<Record<string, string>>;
  readonly onLine: (line: string) => void;
}

export interface RunningAsk {
  readonly result: Promise<AssistantResult>;
  kill(): void;
}

export interface Assistant {
  ask(request: AssistantRequest): RunningAsk;
}
