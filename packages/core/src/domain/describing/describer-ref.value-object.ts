import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type {
  LineStatus,
  LineStatusReason,
  Responsibility,
} from "./responsibility.value-object.js";

export const NONE_REGISTERED =
  "no describer is registered: install a describer plugin and register it with recognizer plugin register <program|path>";

const RUN_PLACEHOLDERS = ["{repository}", "{module}", "{request}"];

export type LineKindOf = "current" | "out-of-date" | "missing";

export class DescriberRef {
  static readonly RUN_WORDS: readonly string[] = [
    "run",
    "--model",
    "{model}",
    "{request}",
  ];

  constructor(
    readonly command: readonly string[],
    readonly version: string,
  ) {}

  statusOf(entry: Responsibility | undefined, sourceHash: string): LineStatus {
    if (entry === undefined) {
      return { status: "missing" };
    }

    const reasons: LineStatusReason[] = [];

    if (entry.sourceHash !== sourceHash) {
      reasons.push("source");
    }

    if (JSON.stringify(entry.describer) !== JSON.stringify(this.command)) {
      reasons.push("describer");
    }

    if (!this.versionMatches(entry.version)) {
      reasons.push("version");
    }

    return reasons.length === 0
      ? { status: "current" }
      : { status: "out-of-date", reasons };
  }

  kindOf(
    entry: Responsibility | undefined,
    hash: string | undefined,
  ): LineKindOf {
    if (entry === undefined) {
      return "missing";
    }

    if (hash === undefined) {
      return "out-of-date";
    }

    return this.statusOf(entry, hash).status === "current"
      ? "current"
      : "out-of-date";
  }

  unsetProblem(
    values: Readonly<Record<string, string | number | boolean>>,
  ): string | null {
    for (const item of this.command) {
      for (const match of item.matchAll(/\{(\w+)\}/g)) {
        const key = match[1] as string;

        if (!RUN_PLACEHOLDERS.includes(match[0]) && !(key in values)) {
          return `describing.${key} is not set in config.json and the describer publishes no default`;
        }
      }
    }

    return null;
  }

  filled(
    root: RepositoryRoot,
    module: string,
    request: string,
    values: Readonly<Record<string, string | number | boolean>>,
  ): string[] {
    return this.command.map((item) => {
      let filled = item
        .split("{repository}")
        .join(root.value)
        .split("{module}")
        .join(module)
        .split("{request}")
        .join(request);

      for (const [key, value] of Object.entries(values)) {
        filled = filled.split(`{${key}}`).join(String(value));
      }

      return filled;
    });
  }

  private versionMatches(recorded: string): boolean {
    if (recorded === this.version) {
      return true;
    }

    return (
      this.command.some((item) => item.includes("{model}")) &&
      recorded.startsWith(`${this.version}+`)
    );
  }
}
