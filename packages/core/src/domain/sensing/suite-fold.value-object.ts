import type { SuiteRef } from "../run/scan-plan.value-object.js";
import {
  Age,
  type SuiteRunning,
  type SuiteStanding,
  SuiteStandingState,
  type SuiteState,
} from "./suite-standing.value-object.js";

export type FoldSummary = {
  readonly kind: SuiteState["kind"];
  readonly text: string;
};

export type SuiteRowFacts = {
  readonly sensor: string;
  readonly name: string;
  readonly tag: string;
  readonly ticked: boolean;
  readonly disabled: boolean;
  readonly state: SuiteState;
};

type SuiteDirectory = { readonly name: string; readonly directory: string };

export class SuiteSummary {
  constructor(
    private readonly input: {
      all: number;
      results: (SuiteStanding | undefined)[];
      running: SuiteRunning | null;
      now: number;
    },
  ) {}

  value(): FoldSummary {
    const { results, now } = this.input;

    if (results.length === 0) {
      return { kind: "never", text: "none" };
    }

    if (this.input.running !== null) {
      const { suite, done, total, stage } = this.input.running;

      return {
        kind: "running",
        text:
          done !== null && total !== null
            ? `${suite} ${done}/${total}`
            : (stage ?? (suite === "" ? "running" : suite)),
      };
    }

    const states = results.map((result) =>
      new SuiteStandingState(result, now).state(),
    );
    const failed = states.filter(({ kind }) => kind === "failed").length;

    if (failed > 0) {
      return { kind: "failed", text: this.prefixed(`${failed} failed`) };
    }

    if (states.some(({ kind }) => kind === "never")) {
      return { kind: "never", text: this.prefixed("never") };
    }

    if (states.some(({ kind }) => kind === "partial")) {
      return { kind: "partial", text: this.prefixed("partial") };
    }

    const oldest = Math.min(
      ...results.map((result) =>
        result === undefined ? now : (result.at ?? now),
      ),
    );

    return {
      kind: "ok",
      text: this.prefixed(new Age(oldest, now).text("short")),
    };
  }

  private prefixed(text: string): string {
    const ticked = this.input.results.length;

    return ticked < this.input.all
      ? `${ticked}/${this.input.all} · ${text}`
      : text;
  }
}

export class SuitesBehind {
  constructor(private readonly suites: readonly SuiteDirectory[]) {}

  counts(input: {
    files: readonly string[];
    recorded: ReadonlySet<string> | readonly string[];
    current: ReadonlySet<string> | readonly string[];
  }): Map<string, number> {
    const fresh = new Set(input.current);
    const recorded = new Set(input.recorded);
    const behind = new Map(this.suites.map(({ name }) => [name, 0]));

    for (const file of input.files) {
      if (!recorded.has(file) || fresh.has(file)) {
        continue;
      }

      let owner: { name: string; length: number } | null = null;

      for (const { name, directory } of this.suites) {
        const length = this.trimmed(directory).length;

        if (
          this.covers(directory, file) &&
          (owner === null || length > owner.length)
        ) {
          owner = { name, length };
        }
      }

      if (owner !== null) {
        behind.set(owner.name, (behind.get(owner.name) ?? 0) + 1);
      }
    }

    return behind;
  }

  private trimmed(directory: string): string {
    return directory === "." ? "" : directory.replace(/\/+$/, "");
  }

  private covers(directory: string, file: string): boolean {
    const root = this.trimmed(directory);

    return root === "" || file === root || file.startsWith(`${root}/`);
  }
}

export class SuiteFold {
  constructor(
    private readonly input: {
      suites: SuiteRef[];
      results: readonly SuiteStanding[] | undefined;
      running: SuiteRunning | null;
      now: number;
    },
  ) {}

  rows(input: {
    sensor: string;
    ticked: string[];
    locked: boolean;
    behind: ReadonlyMap<string, number>;
  }): SuiteRowFacts[] {
    const { results, running, now } = this.input;

    return this.input.suites.map(({ name, language }) => ({
      sensor: input.sensor,
      name,
      tag: language,
      ticked: input.ticked.includes(name),
      disabled: input.locked,
      state: new SuiteStandingState(
        results?.find((result) => result.name === name),
        now,
      ).state(
        running?.suite === name ? running : null,
        input.behind.get(name) ?? 0,
      ),
    }));
  }

  ticked(ticked: string[]): (SuiteStanding | undefined)[] {
    return this.input.suites
      .filter(({ name }) => ticked.includes(name))
      .map(({ name }) =>
        this.input.results?.find((result) => result.name === name),
      );
  }

  fold(input: {
    ticked: string[];
    tests: readonly SuiteDirectory[];
    files: readonly string[];
    measured: boolean;
    freshness:
      | { recorded: readonly string[]; current: readonly string[] }
      | undefined;
  }): { summary: FoldSummary; behind: Map<string, number> } {
    const summary = new SuiteSummary({
      all: this.input.suites.length,
      results: this.ticked(input.ticked),
      running: this.input.running,
      now: this.input.now,
    }).value();
    const behind =
      !input.measured || input.freshness === undefined
        ? new Map<string, number>()
        : new SuitesBehind(input.tests).counts({
            files: input.files,
            recorded: input.freshness.recorded,
            current: input.freshness.current,
          });

    return { summary, behind };
  }
}
