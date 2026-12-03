import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { ApplyEvent, SetupChoices, Survey, TryEvent } from "recognizer";
import { coreReply } from "./scan-source";
import type {
  ApplyResultEvent,
  RecommendRead,
  SetupPort,
  SetupPreview,
  SetupSurveyRead,
  TryResultEvent,
} from "./setup-port";
import type { SetupLine } from "./setup-progress";

type SetupRun =
  | { status: "finished"; result: unknown }
  | { status: "failed"; reason: string }
  | { status: "refused"; reason: string };

type SetupItem = {
  setup?: string;
  line?: string;
  event?: unknown;
};

export class SetupSource implements SetupPort {
  survey(
    extract: boolean,
    onLine: (line: SetupLine) => void,
  ): Promise<SetupSurveyRead> {
    return this.start<SetupSurveyRead>(
      "survey",
      { extract },
      this.setupLines(onLine),
    );
  }

  recommend(
    prompt: string,
    schema: unknown,
    onLine: (line: string) => void,
  ): Promise<RecommendRead> {
    return this.start<RecommendRead>(
      "recommend",
      { prompt, schema },
      this.lines(onLine),
    );
  }

  apply(
    choices: SetupChoices,
    onEvent: (event: ApplyEvent) => void,
  ): Promise<ApplyResultEvent> {
    return this.stream<ApplyEvent, ApplyResultEvent>("apply", choices, onEvent);
  }

  tryRunners(
    choices: SetupChoices,
    onEvent: (event: TryEvent) => void,
  ): Promise<TryResultEvent> {
    return this.stream<TryEvent, TryResultEvent>("try", choices, onEvent);
  }

  async preview(survey: Survey, choices: SetupChoices): Promise<SetupPreview> {
    return coreReply<SetupPreview>(
      await invoke("core_call", {
        op: "setup.preview",
        args: { survey, choices },
      }),
    );
  }

  async stop(): Promise<void> {
    await invoke("core_call", { op: "setup.stop", args: {} });
  }

  private async start<T>(
    action: string,
    args: Record<string, unknown>,
    onItem: (item: SetupItem) => void,
  ): Promise<T> {
    const unlisten = await listen<SetupItem>("core-event", (message) => {
      if (message.payload.setup === action) {
        onItem(message.payload);
      }
    });

    try {
      return coreReply<T>(
        await invoke("core_call", {
          op: "setup.start",
          args: { action, ...args },
        }),
      );
    } finally {
      unlisten();
    }
  }

  private async stream<E extends { event: string }, R extends E>(
    action: "apply" | "try",
    choices: SetupChoices,
    onEvent: (event: E) => void,
  ): Promise<R> {
    const run = await this.start<SetupRun>(action, { choices }, (item) => {
      if (item.event !== undefined) {
        onEvent(item.event as E);
      }
    });

    if (run.status === "finished") {
      return run.result as R;
    }

    throw new Error(run.reason);
  }

  private lines(onLine: (line: string) => void): (item: SetupItem) => void {
    return (item) => {
      if (item.line !== undefined) {
        onLine(item.line);
      }
    };
  }

  private setupLines(
    onLine: (line: SetupLine) => void,
  ): (item: SetupItem) => void {
    return this.lines((text) => {
      try {
        onLine(JSON.parse(text) as SetupLine);
      } catch {
        return;
      }
    });
  }
}
