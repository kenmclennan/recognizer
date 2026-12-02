import type { AssistantResult } from "./assistant.port.js";
import { SETUP_ASSISTANT_TEXT } from "./setup-assistant-text.value-object.js";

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
    const words = SETUP_ASSISTANT_TEXT;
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
        reason:
          text === null
            ? `${words.program} answered without a proposal`
            : words.signed_out_markers.some((marker) =>
                  text.toLowerCase().includes(marker),
                )
              ? words.signed_out_reason
              : text,
        subtype: facts.subtype,
        costUsd: facts.costUsd,
        durationMs: facts.durationMs,
      };
    }

    const detail = this.result.stderr;
    const lower = detail.toLowerCase();
    const limited = words.limit_markers.some((marker) =>
      lower.includes(marker),
    );

    return {
      status: "failed",
      reason: limited
        ? `${words.program} hit a usage or rate limit: ${this.tail(detail)}`
        : `${words.program} exited ${this.result.exit === null ? "by signal" : this.result.exit} without an answer: ${this.tail(detail)}`,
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
