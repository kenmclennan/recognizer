import type { SuiteResult } from "./sensor-findings.value-object.js";

export type SuiteStanding = {
  readonly name: string;
  readonly kind: "ok" | "failed" | "partial" | "never";
  readonly at: number | null;
  readonly measured: number;
  readonly total: number;
  readonly reason: string | null;
};

export type SuiteRunning = {
  readonly suite: string;
  readonly done: number | null;
  readonly total: number | null;
  readonly stage?: string;
};

export type SuiteState = {
  readonly kind: SuiteStanding["kind"] | "running" | "stale";
  readonly text: string;
  readonly title: string;
};

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export type AgeStyle = "long" | "short";

const AGE_WORDS = {
  long: {
    now: "just now",
    text: (count: number, unit: string) =>
      `${count} ${unit}${count === 1 ? "" : "s"} ago`,
    minute: "minute",
    hour: "hour",
    day: "day",
  },
  short: {
    now: "now",
    text: (count: number, unit: string) => `${count}${unit}`,
    minute: "m",
    hour: "h",
    day: "d",
  },
} as const;

export class Age {
  constructor(
    private readonly scannedAt: number,
    private readonly now: number,
  ) {}

  text(style: AgeStyle = "long"): string {
    const words = AGE_WORDS[style];
    const elapsed = Math.max(0, this.now - this.scannedAt);

    if (elapsed < MINUTE) {
      return words.now;
    }

    if (elapsed < HOUR) {
      return words.text(Math.floor(elapsed / MINUTE), words.minute);
    }

    if (elapsed < DAY) {
      return words.text(Math.floor(elapsed / HOUR), words.hour);
    }

    return words.text(Math.floor(elapsed / DAY), words.day);
  }
}

export class SuiteStandings {
  constructor(private readonly results: readonly SuiteResult[] | undefined) {}

  all(): SuiteStanding[] | null {
    return this.results === undefined
      ? null
      : this.results.map((one) => this.standing(one));
  }

  private standing(result: SuiteResult): SuiteStanding {
    const parsed =
      result.ranAt === null ? Number.NaN : Date.parse(result.ranAt);

    return {
      name: result.name,
      kind: result.status,
      at: Number.isNaN(parsed) ? null : parsed,
      measured: result.measured ?? 0,
      total: result.total ?? 0,
      reason: result.reason ?? null,
    };
  }
}

export class SuiteStandingState {
  constructor(
    private readonly standing: SuiteStanding | undefined,
    private readonly now: number,
  ) {}

  state(running: SuiteRunning | null = null, behind = 0): SuiteState {
    const standing = this.standing;
    const now = this.now;

    if (running !== null) {
      const counted = running.done !== null && running.total !== null;

      return {
        kind: "running",
        text: counted ? `${running.done}/${running.total}` : "running",
        title: counted
          ? `${running.done} of ${running.total} functions`
          : "running",
      };
    }

    if (standing === undefined || standing.kind === "never") {
      return { kind: "never", text: "never", title: "never run" };
    }

    const short =
      standing.at === null ? "" : new Age(standing.at, now).text("short");
    const age = standing.at === null ? "" : new Age(standing.at, now).text();

    switch (standing.kind) {
      case "ok":
        if (behind > 0) {
          return {
            kind: "stale",
            text: `${behind} out of date`,
            title: `${behind} ${behind === 1 ? "file" : "files"} out of date, ran ${age}`,
          };
        }

        return { kind: "ok", text: short, title: `current, ${age}` };
      case "failed":
        return {
          kind: "failed",
          text: short,
          title:
            standing.reason === null
              ? `failed ${age}`
              : `failed ${age}: ${standing.reason}`,
        };
      case "partial":
        return {
          kind: "partial",
          text: `${standing.measured}/${standing.total}`,
          title: `${standing.measured} of ${standing.total} functions, ${age}`,
        };
    }
  }
}
