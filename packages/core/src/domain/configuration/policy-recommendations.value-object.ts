import { PolicyCheck } from "../analysis/policy-check.value-object.js";
import type { PolicyRule } from "../analysis/policy-rule.value-object.js";
import { InvalidRequest } from "../invalid-request.js";
import type { Repository } from "../repository.js";
import type {
  DroppedCard,
  ForbidCard,
  PolicyCard,
  Recommendation,
} from "./policy-card.value-object.js";
import { PolicyDocument } from "./policy-document.entity.js";
import { ProposedCard } from "./proposed-card.value-object.js";

type Document = Record<string, unknown>;

export class PolicyRecommendations {
  private constructor(
    private readonly document: Document,
    private readonly repository: Repository,
  ) {}

  static against(
    document: Document,
    repository: Repository,
  ): PolicyRecommendations {
    return new PolicyRecommendations(document, repository);
  }

  private static isRecord(value: unknown): value is Document {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private static listOf(value: unknown): unknown[] {
    return Array.isArray(value) ? value : value === undefined ? [] : [value];
  }

  private static sameList(a: unknown, b: string[]): boolean {
    const items = PolicyRecommendations.listOf(a);

    return (
      items.length === b.length && items.every((item, at) => item === b[at])
    );
  }

  private static forbidPresent(
    document: Document,
    from: string[],
    to: string[],
  ): boolean {
    return PolicyRecommendations.listOf(document.forbid).some((entry) => {
      if (typeof entry === "string") {
        const [left, right] = entry.split("->").map((part) => part.trim());

        return (
          from.length === 1 &&
          to.length === 1 &&
          left === from[0] &&
          right === to[0]
        );
      }

      return (
        PolicyRecommendations.isRecord(entry) &&
        PolicyRecommendations.sameList(entry.from, from) &&
        PolicyRecommendations.sameList(entry.to, to)
      );
    });
  }

  private static rulesOf(body: Document): readonly PolicyRule[] {
    const read = PolicyDocument.of(body).read();

    if (!read.ok) {
      throw new InvalidRequest(read.messages);
    }

    return read.rules;
  }

  private alreadyPresent(card: PolicyCard): boolean {
    const document = this.document;

    if (card.kind === "ignore") {
      const present = PolicyRecommendations.listOf(document.ignore);

      return card.globs.every((glob) => present.includes(glob));
    }

    if (card.kind === "entry") {
      const present = PolicyRecommendations.listOf(document.entry);

      return card.paths.every((path) => present.includes(path));
    }

    return (
      PolicyRecommendations.forbidPresent(document, card.from, card.to) &&
      (!card.both ||
        PolicyRecommendations.forbidPresent(document, card.to, card.from))
    );
  }

  private refusalOf(card: PolicyCard): string | null {
    const body =
      card.kind === "ignore"
        ? { ignore: card.globs }
        : card.kind === "entry"
          ? { entry: card.paths }
          : {
              forbid: [
                { from: card.from, to: card.to },
                ...(card.both ? [{ from: card.to, to: card.from }] : []),
              ],
            };

    const read = PolicyDocument.of(body).read();

    return read.ok ? null : read.messages.join("; ");
  }

  private todayFor(card: ForbidCard): {
    count: number;
    example: string | null;
  } {
    const document = this.document;
    const directions = [{ from: card.from, to: card.to }];

    if (card.both) {
      directions.push({ from: card.to, to: card.from });
    }

    const rules = PolicyRecommendations.rulesOf({
      ...(document.ignore === undefined ? {} : { ignore: document.ignore }),
      forbid: directions,
    });
    let count = 0;
    let example: string | null = null;

    for (const violation of new PolicyCheck(
      this.repository,
      rules,
    ).violations()) {
      for (const one of violation.dependencies) {
        count += 1;
        example ??= `${violation.file} -> ${one.to}`;
      }
    }

    return { count, example };
  }

  recommend(input: unknown): Recommendation {
    if (
      !PolicyRecommendations.isRecord(input) ||
      !Array.isArray(input.entries)
    ) {
      throw new InvalidRequest(["the recommendation has no entries list"]);
    }

    const entries: PolicyCard[] = [];
    const dropped: DroppedCard[] = [];

    input.entries.forEach((raw: unknown, index: number) => {
      const proposed = ProposedCard.parse(raw);

      if (proposed === null) {
        throw new InvalidRequest([`entry ${index + 1} has the wrong shape`]);
      }

      const card = proposed.card;

      if (this.alreadyPresent(card)) {
        dropped.push({
          index,
          kind: card.kind,
          summary: proposed.summary(),
          reason: "already in the policy",
        });

        return;
      }

      const refusal = this.refusalOf(card);

      if (refusal !== null) {
        dropped.push({
          index,
          kind: card.kind,
          summary: proposed.summary(),
          reason: refusal,
        });

        return;
      }

      entries.push(
        card.kind === "forbid" ? { ...card, today: this.todayFor(card) } : card,
      );
    });

    return { entries, dropped };
  }
}
