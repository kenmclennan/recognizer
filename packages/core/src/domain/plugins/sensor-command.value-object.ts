import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export const NO_RUN_LINE =
  "the describer does not speak the plugin verbs: its command has no run element";

export type DescriberCheck =
  | { readonly kind: "no-run" }
  | { readonly kind: "passed" }
  | {
      readonly kind: "failed";
      readonly program: string;
      readonly words: string[];
      readonly started: boolean;
      readonly status: number | null;
    };

export type DescriberCheckRun = (
  program: string,
  args: string[],
  cwd: string,
) => { readonly started: boolean; readonly status: number | null };

export interface RunSplit {
  readonly prefix: string[];
  readonly rest: string[];
}

export interface CheckArgumentOptions {
  readonly work?: boolean;
  readonly modules?: string;
  readonly suites?: string;
}

export class SensorCommand {
  private static readonly DROPPED_PAIRS = [
    "--commit",
    "--output",
    "--modules",
    "--suites",
  ];

  constructor(readonly words: readonly string[]) {}

  static running(
    program: readonly string[],
    settings: Record<string, unknown>,
  ): SensorCommand {
    return new SensorCommand([
      ...program,
      "run",
      "--repository",
      "{repository}",
      "--commit",
      "{commit}",
      "--output",
      "{output}",
      "--settings",
      JSON.stringify(settings),
    ]);
  }

  list(): string[] {
    return [...this.words];
  }

  key(): string {
    return this.words.join("\0");
  }

  splitAtRun(): RunSplit | null {
    const at = this.words.indexOf("run");

    return at === -1
      ? null
      : { prefix: this.words.slice(0, at), rest: this.words.slice(at + 1) };
  }

  checkable(manifest: readonly string[] | undefined): boolean {
    return manifest !== undefined && this.splitAtRun() !== null;
  }

  notInstalled(): string {
    return `${this.words[0]} is not installed`;
  }

  stripped(root: RepositoryRoot, keep: readonly string[] = []): string[] {
    const kept: string[] = [];

    for (let at = 0; at < this.words.length; at += 1) {
      const item = this.words[at] as string;

      if (SensorCommand.DROPPED_PAIRS.includes(item) && !keep.includes(item)) {
        at += 1;

        continue;
      }

      kept.push(item.split("{repository}").join(root.value));
    }

    return kept;
  }

  checkArguments(
    root: RepositoryRoot,
    run: boolean,
    options: CheckArgumentOptions = {},
  ): string[] {
    const { prefix, rest } = this.splitAtRun() ?? { prefix: [], rest: [] };

    return [
      ...prefix,
      "check",
      ...new SensorCommand(rest).stripped(root, ["--suites"]),
      ...(run ? ["--run"] : []),
      ...(options.work === true ? ["--work"] : []),
      ...(options.modules === undefined ? [] : ["--modules", options.modules]),
      ...(options.suites === undefined ? [] : ["--suites", options.suites]),
    ];
  }
}
