import { PolicyCheck } from "../analysis/policy-check.value-object.js";
import { InvalidRequest } from "../invalid-request.js";
import type { Repository } from "../repository.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { PolicyRepository } from "./policy.repository.js";
import type {
  DroppedCard,
  ForbidCard,
  PolicyCard,
  Recommendation,
} from "./policy-card.value-object.js";
import { ProposedCard } from "./proposed-card.value-object.js";

type Document = Record<string, unknown>;

export class PolicyRecommendations {
  private constructor(
    private readonly policy: PolicyRepository,
    private readonly root: RepositoryRoot,
    private readonly repository: Repository,
  ) {}

  static against(
    policy: PolicyRepository,
    root: RepositoryRoot,
    repository: Repository,
  ): PolicyRecommendations {
    return new PolicyRecommendations(policy, root, repository);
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

  private alreadyPresent(card: PolicyCard, document: Document): boolean {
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

    try {
      this.policy.parseDocument(body);

      return null;
    } catch (error) {
      return error instanceof InvalidRequest
        ? error.messages.join("; ")
        : (error as Error).message;
    }
  }

  private todayFor(
    card: ForbidCard,
    document: Document,
  ): { count: number; example: string | null } {
    const directions = [{ from: card.from, to: card.to }];

    if (card.both) {
      directions.push({ from: card.to, to: card.from });
    }

    const rules = this.policy.parseDocument({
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

    const document = this.policy.document(this.root);
    const entries: PolicyCard[] = [];
    const dropped: DroppedCard[] = [];

    input.entries.forEach((raw: unknown, index: number) => {
      const proposed = ProposedCard.parse(raw);

      if (proposed === null) {
        throw new InvalidRequest([`entry ${index + 1} has the wrong shape`]);
      }

      const card = proposed.card;

      if (this.alreadyPresent(card, document)) {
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
        card.kind === "forbid"
          ? { ...card, today: this.todayFor(card, document) }
          : card,
      );
    });

    return { entries, dropped };
  }
}
