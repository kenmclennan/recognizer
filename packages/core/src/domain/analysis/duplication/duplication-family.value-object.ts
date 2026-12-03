import { Warning } from "../warning.entity.js";
import { CodePointText } from "./code-point-text.value-object.js";
import type { DuplicationUnit } from "./duplication-unit.value-object.js";
import { Similarity } from "./similarity.value-object.js";

export const PRINCIPLE = "dont-repeat-yourself";
export const FIX_PATTERN = "extract-shared-function";

export class DuplicationFamily {
  readonly members: readonly DuplicationUnit[];

  constructor(
    members: readonly DuplicationUnit[],
    readonly score: number,
  ) {
    this.members = [...members].sort((a, b) =>
      new CodePointText(a.identity).compareTo(b.identity),
    );
  }

  warning(): Warning {
    const members = this.members;
    const first = members[0] as DuplicationUnit;
    const second = members[1] as DuplicationUnit;
    const similarity = new Similarity(this.score);

    let id: string;
    let summary: string;

    if (members.length === 2) {
      id = `duplication:${first.identity}|${second.identity}`;
      summary = `${first.qualified} in ${first.module} is ${similarity.percent()}% similar to ${second.qualified} in ${second.module}`;
    } else {
      id = `duplication:${first.identity}|${second.identity}#${members.length}`;

      const prefix = this.sharedPrefix();

      summary =
        prefix === null
          ? `${members.length} functions share one structure: ${members.map((unit) => `${unit.qualified} in ${unit.module}`).join(", ")}`
          : `${members.length} methods of ${prefix} share one structure`;
    }

    return new Warning({
      id,
      kind: "duplication",
      principle: PRINCIPLE,
      fixPattern: FIX_PATTERN,
      summary,
      files: [...new Set(members.map((unit) => unit.module))].sort((a, b) =>
        new CodePointText(a).compareTo(b),
      ),
      members: members.map((unit) => unit.member()),
      measures: { similarity: similarity.rounded() },
    });
  }

  private sharedPrefix(): string | null {
    const members = this.members;

    if (new Set(members.map((unit) => unit.file)).size !== 1) {
      return null;
    }

    const prefixes = new Set(
      members.map((unit) => {
        const dot = unit.qualified.lastIndexOf(".");

        return dot === -1 ? "" : unit.qualified.slice(0, dot);
      }),
    );

    if (prefixes.size !== 1) {
      return null;
    }

    const [prefix] = prefixes;

    return prefix === "" || prefix === undefined ? null : prefix;
  }
}
