import type { JsonText } from "./json-text.port.js";

interface ReadinessGap {
  readonly suite: string | null;
  readonly line: string;
  readonly output?: string;
}

interface ReadinessDocument {
  readonly sensors?: readonly { readonly gaps?: readonly ReadinessGap[] }[];
}

export class ReadinessAnswer {
  static readonly NO_ANSWER = "the readiness check gave no answer";

  private constructor(private readonly gaps: readonly ReadinessGap[] | null) {}

  static unanswered(): ReadinessAnswer {
    return new ReadinessAnswer(null);
  }

  static of(json: JsonText, text: string): ReadinessAnswer {
    let parsed: ReadinessDocument | null;

    try {
      parsed = json.parse(text) as ReadinessDocument | null;
    } catch {
      return ReadinessAnswer.unanswered();
    }

    return new ReadinessAnswer(
      (parsed?.sensors ?? []).flatMap((sensor) => sensor.gaps ?? []),
    );
  }

  answered(): boolean {
    return this.gaps !== null;
  }

  linesFor(suite: string): string[] {
    if (this.gaps === null) {
      return [ReadinessAnswer.NO_ANSWER];
    }

    return [
      ...new Set(
        this.gaps.filter((gap) => gap.suite === suite).map((gap) => gap.line),
      ),
    ];
  }

  outputsFor(suite: string): string[] {
    if (this.gaps === null) {
      return [];
    }

    return [
      ...new Set(
        this.gaps
          .filter((gap) => gap.suite === suite)
          .flatMap((gap) =>
            gap.output === undefined || gap.output === "" ? [] : [gap.output],
          ),
      ),
    ];
  }
}
