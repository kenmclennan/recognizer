import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PolicyRecommendations } from "../../src/domain/configuration/policy-recommendations.value-object.js";
import { ProposedCard, Repository, RepositoryRoot } from "../../src/index.js";
import { FakePolicyRepository } from "../fakes/fake-policy-repository.js";
import { repositoryFromScan } from "./scan-fixture.js";

const REPO = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);
const ROOT = "/work/repository";

const scan = repositoryFromScan(
  JSON.parse(readFileSync(join(REPO, "fixtures/setup-loom/scan.json"), "utf8")),
);

function policyOf(
  document: Record<string, unknown> | null,
): FakePolicyRepository {
  const policy = new FakePolicyRepository();

  policy.raw = document ?? {};

  return policy;
}

const forbid = (
  from: string[],
  to: string[],
  both = false,
): Record<string, unknown> => ({
  kind: "forbid",
  from,
  to,
  both,
  why: "w",
  based_on: "b",
});

describe("setup recommend", () => {
  it("each accepted kind maps to exactly its commands", () => {
    const cards = [
      { kind: "ignore", globs: ["a/*", "b/*"], why: "w", based_on: "b" },
      { kind: "entry", paths: ["src/main.ts"], why: "w", based_on: "b" },
      forbid(["ui/**"], ["db/**", "net/**"]),
      forbid(["ui/**"], ["db/**"], true),
    ].map((card) => ProposedCard.parse(card));

    expect(cards.every((card) => card !== null)).toBe(true);
    expect((cards[0] as ProposedCard).commands()).toEqual([
      ["recognizer", "policy", "--add", "ignore", "a/*"],
      ["recognizer", "policy", "--add", "ignore", "b/*"],
    ]);
    expect((cards[1] as ProposedCard).commands()).toEqual([
      ["recognizer", "policy", "--add", "entry", "src/main.ts"],
    ]);
    expect((cards[2] as ProposedCard).commands()).toEqual([
      [
        "recognizer",
        "policy",
        "--add-forbid",
        "--from",
        "ui/**",
        "--to",
        "db/**",
        "--to",
        "net/**",
      ],
    ]);
    expect((cards[3] as ProposedCard).commands()).toEqual([
      [
        "recognizer",
        "policy",
        "--add-forbid",
        "--from",
        "ui/**",
        "--to",
        "db/**",
      ],
      [
        "recognizer",
        "policy",
        "--add-forbid",
        "--from",
        "db/**",
        "--to",
        "ui/**",
      ],
    ]);
  });

  it("drops a card already in the policy and one the policy parser refuses, naming each", () => {
    const answer = PolicyRecommendations.against(
      policyOf({ ignore: ["scripts/*"] }),
      RepositoryRoot.of(ROOT),
      scan,
    ).recommend({
      entries: [
        { kind: "ignore", globs: ["scripts/*"], why: "w", based_on: "b" },
        { kind: "entry", paths: ["   "], why: "w", based_on: "b" },
        {
          kind: "entry",
          paths: ["app/src/main.ts"],
          why: "w",
          based_on: "b",
        },
      ],
    });

    expect(answer.entries).toHaveLength(1);
    expect(answer.dropped.map((one) => one.reason)).toEqual([
      "already in the policy",
      expect.stringMatching(/non-empty string/),
    ]);
    expect(answer.dropped.map((one) => one.summary)).toEqual([
      "ignore scripts/*",
      "entry    ",
    ]);
  });

  it("shows a count, a zero and a named drop for three forbid cards", () => {
    const answer = PolicyRecommendations.against(
      policyOf(null),
      RepositoryRoot.of(ROOT),
      scan,
    ).recommend({
      entries: [
        forbid(["app/**"], ["engine/**"]),
        forbid(["engine/**"], ["app/**"]),
        forbid([" "], ["app/**"]),
      ],
    });
    const today = answer.entries.map((card) =>
      card.kind === "forbid" ? card.today : undefined,
    );

    expect(today).toEqual([
      { count: 1, example: "app/src/main.ts -> engine/src/index.ts" },
      { count: 0, example: null },
    ]);
    expect(answer.dropped).toHaveLength(1);
    expect(answer.dropped[0]?.kind).toBe("forbid");
  });

  it("counts both directions of a mutual rule and ignores what the policy ignores", () => {
    const both = PolicyRecommendations.against(
      policyOf(null),
      RepositoryRoot.of(ROOT),
      scan,
    ).recommend({ entries: [forbid(["app/**"], ["engine/**"], true)] });
    const ignoring = PolicyRecommendations.against(
      policyOf({ ignore: ["engine/src/index.ts"] }),
      RepositoryRoot.of(ROOT),
      scan,
    ).recommend({ entries: [forbid(["app/**"], ["engine/**"])] });

    expect(both.entries[0]).toMatchObject({ today: { count: 1 } });
    expect(ignoring.entries[0]).toMatchObject({ today: { count: 0 } });
  });

  it("refuses an input that is not a recommendation", () => {
    expect(() =>
      PolicyRecommendations.against(
        policyOf(null),
        RepositoryRoot.of(ROOT),
        Repository.empty,
      ).recommend({ entries: [{ kind: "x" }] }),
    ).toThrow(/wrong shape/);
    expect(() =>
      PolicyRecommendations.against(
        policyOf(null),
        RepositoryRoot.of(ROOT),
        Repository.empty,
      ).recommend([]),
    ).toThrow(/no entries/);
  });
});
