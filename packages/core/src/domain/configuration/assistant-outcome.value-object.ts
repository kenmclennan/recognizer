import type { AssistantResult } from "./assistant.port.js";
import { SetupAssistantText } from "./setup-assistant-text.value-object.js";

export type RecommendOutcome =
  | {
      status: "proposal";
      output: unknown;
      costUsd: number | null;
      durationMs: number | null;
      denials: number;
    }
  | {
      status: "failed";
      reason: string;
      subtype: string | null;
      costUsd: number | null;
      durationMs: number | null;
    }
  | { status: "cancelled" }
  | { status: "refused"; reason: string }
  | { status: "unavailable"; reason: string };

export class AssistantOutcome {
  private static readonly STDERR_CHARS = 2000;

  private constructor(private readonly result: AssistantResult) {}

  static of(result: AssistantResult): AssistantOutcome {
    return new AssistantOutcome(result);
  }

  outcome(): RecommendOutcome {
    const words = new SetupAssistantText();
    const facts = this.result.answer;

    if (facts !== null) {
      if (facts.structured !== null && !facts.isError) {
        return {
          status: "proposal",
          output: facts.structured,
          costUsd: facts.costUsd,
          durationMs: facts.durationMs,
          denials: facts.denials,
        };
      }

      const text =
        facts.text !== null && facts.text.trim() !== "" ? facts.text : null;

      return {
        status: "failed",
        reason: text === null ? words.noProposal() : words.answerFailure(text),
        subtype: facts.subtype,
        costUsd: facts.costUsd,
        durationMs: facts.durationMs,
      };
    }

    const detail = this.result.stderr;

    return {
      status: "failed",
      reason: words.exitFailure(this.result.exit, detail, this.tail(detail)),
      subtype: null,
      costUsd: null,
      durationMs: null,
    };
  }

  rejected(reason: string): RecommendOutcome {
    return {
      status: "failed",
      reason: this.tail(reason),
      subtype: null,
      costUsd: this.result.answer?.costUsd ?? null,
      durationMs: this.result.answer?.durationMs ?? null,
    };
  }

  private tail(text: string): string {
    return Array.from(text).slice(-AssistantOutcome.STDERR_CHARS).join("");
  }
}
