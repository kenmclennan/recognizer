import type { ForgeResult } from "./forge.port.js";

export type GhStatus = "ok" | "missing" | "signed-out" | "failed";

export class ForgeReply {
  static readonly TIMEOUT_MS = 20_000;

  private constructor(
    readonly status: GhStatus,
    readonly detail: string,
    readonly document: unknown,
  ) {}

  static of(result: ForgeResult, failure: string): ForgeReply {
    if (!result.started) {
      return new ForgeReply("missing", "", null);
    }

    if (result.timedOut === true) {
      return new ForgeReply(
        "failed",
        "gh did not answer within 20 seconds",
        null,
      );
    }

    if (result.status === 0 && result.unparseable !== undefined) {
      return new ForgeReply(
        "failed",
        `gh answered with output that is not JSON: ${result.unparseable}`,
        null,
      );
    }

    if (result.status === 0) {
      return new ForgeReply("ok", "", result.document);
    }

    if (result.status === 4 && result.stderr.includes("gh auth login")) {
      return new ForgeReply(
        "signed-out",
        ForgeReply.firstLine(result.stderr),
        null,
      );
    }

    return new ForgeReply(
      "failed",
      ForgeReply.firstLine(result.stderr) || failure,
      null,
    );
  }

  private static firstLine(text: string): string {
    return (text.split("\n")[0] ?? "").trim();
  }
}
