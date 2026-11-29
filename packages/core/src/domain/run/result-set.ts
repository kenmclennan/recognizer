import { InvalidEntity } from "../invalid-entity.js";
import type { Run } from "./run.js";

export interface ResultAt {
  commit: string;
  modified: boolean;
}

export interface ReportedResult {
  findings: string | null;
  overlay: string | null;
  inputsDigest: string | null;
  testsDigest: string | null;
  reportedAt: string | null;
  inputs: Readonly<Record<string, string>> | null;
}

export interface PluginResult extends ReportedResult {
  findingsUnreadable: boolean;
  overlayUnreadable: boolean;
}

export interface ResultEntry {
  at: ResultAt;
  result: PluginResult;
}

export interface ResultEntryView {
  commit: string;
  modified: boolean;
  findings: string | null;
  overlay: string | null;
  inputsDigest: string | null;
  testsDigest: string | null;
  reportedAt: string | null;
  findingsUnreadable: boolean;
  overlayUnreadable: boolean;
}

export interface ResultsView {
  findingsUnreadable: number;
  overlayUnreadable: number;
  results: ResultEntryView[];
}

function keyOf(at: ResultAt): string {
  return `${at.commit}\u0000${at.modified ? "modified" : "clean"}`;
}

function ordered(entries: readonly ResultEntry[]): ResultEntry[] {
  return [...entries].sort((a, b) => keyOf(a.at).localeCompare(keyOf(b.at)));
}

export class ResultSet {
  private constructor(
    private readonly byPlugin: ReadonlyMap<string, readonly ResultEntry[]>,
  ) {}

  static empty(): ResultSet {
    return new ResultSet(new Map());
  }

  static inputsDigestOf(inputs: Readonly<Record<string, string>>): string {
    const mask = (1n << 64n) - 1n;
    let hash = 0xcbf29ce484222325n;

    for (const path of Object.keys(inputs).sort()) {
      for (const char of `${path}=${inputs[path]}\n`) {
        hash =
          ((hash ^ BigInt(char.codePointAt(0) as number)) * 0x100000001b3n) &
          mask;
      }
    }

    return hash.toString(16).padStart(16, "0");
  }

  plugins(): string[] {
    return [...this.byPlugin.keys()].sort();
  }

  of(plugin: string): ResultEntry[] {
    return [...(this.byPlugin.get(plugin) ?? [])];
  }

  private with(plugin: string, entries: readonly ResultEntry[]): ResultSet {
    const next = new Map(this.byPlugin);

    next.set(plugin, ordered(entries));

    return new ResultSet(next);
  }

  reported(plugin: string, at: ResultAt, result: ReportedResult): ResultSet {
    const key = keyOf(at);
    const kept = this.of(plugin).filter((entry) => keyOf(entry.at) !== key);

    return this.with(plugin, [
      ...kept,
      {
        at,
        result: {
          ...result,
          findingsUnreadable: false,
          overlayUnreadable: false,
        },
      },
    ]);
  }

  without(plugin: string, at: ResultAt): ResultSet {
    const key = keyOf(at);

    return this.with(
      plugin,
      this.of(plugin).filter((entry) => keyOf(entry.at) !== key),
    );
  }

  findingsFlaggedUnreadable(plugin: string): ResultSet {
    return this.flaggedAll(plugin, { findingsUnreadable: true });
  }

  overlayFlaggedUnreadable(plugin: string): ResultSet {
    return this.flaggedAll(plugin, { overlayUnreadable: true });
  }

  private flaggedAll(
    plugin: string,
    flag: Partial<
      Pick<PluginResult, "findingsUnreadable" | "overlayUnreadable">
    >,
  ): ResultSet {
    const held = this.of(plugin);

    if (held.length === 0) {
      return this;
    }

    return this.with(
      plugin,
      held.map((entry) => ({
        at: entry.at,
        result: { ...entry.result, ...flag },
      })),
    );
  }

  findingsFlaggedUnreadableAt(plugin: string, at: ResultAt): ResultSet {
    const key = keyOf(at);
    const held = this.of(plugin);
    const existing = held.find((entry) => keyOf(entry.at) === key);
    const entry: ResultEntry =
      existing === undefined
        ? {
            at,
            result: {
              findings: null,
              overlay: null,
              inputsDigest: null,
              testsDigest: null,
              reportedAt: null,
              inputs: null,
              findingsUnreadable: true,
              overlayUnreadable: false,
            },
          }
        : { at, result: { ...existing.result, findingsUnreadable: true } };

    return this.with(plugin, [
      ...held.filter((one) => keyOf(one.at) !== key),
      entry,
    ]);
  }

  replaced(
    plugin: string,
    run: Run,
    entries: readonly ResultEntry[],
  ): ResultSet {
    const state = run.plugin(plugin).state;

    if (state !== "finished") {
      throw new InvalidEntity(
        "ResultSet",
        "only a finished run replaces a plugin's results whole",
        `${plugin} is ${state}`,
      );
    }

    return this.with(plugin, entries);
  }

  within(names: readonly string[]): ResultSet {
    const next = new Map<string, readonly ResultEntry[]>();

    for (const name of names) {
      next.set(name, this.of(name));
    }

    return new ResultSet(next);
  }

  view(names: readonly string[]): Record<string, ResultsView> {
    return Object.fromEntries(
      names.map((name) => {
        const entries = this.of(name);

        return [
          name,
          {
            findingsUnreadable: entries.filter(
              ({ result }) => result.findingsUnreadable,
            ).length,
            overlayUnreadable: entries.filter(
              ({ result }) => result.overlayUnreadable,
            ).length,
            results: entries.map(({ at, result }) => ({
              commit: at.commit,
              modified: at.modified,
              findings: result.findings,
              overlay: result.overlay,
              inputsDigest: result.inputsDigest,
              testsDigest: result.testsDigest,
              reportedAt: result.reportedAt,
              findingsUnreadable: result.findingsUnreadable,
              overlayUnreadable: result.overlayUnreadable,
            })),
          },
        ];
      }),
    );
  }
}
