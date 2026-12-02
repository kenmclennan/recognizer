import type { Member } from "../member.js";
import type { Repository } from "../repository.js";
import type { MarkedFile } from "./marked-changes.value-object.js";

export type MemberMarkKind = "added" | "modified" | "removed";

export type MemberScan = Repository;

export type MemberFile = {
  readonly path: string;
  readonly basePath?: string;
  readonly baseText: string | null;
  readonly headText: string | null;
};

export type MemberMarksInput = {
  readonly marked: MarkedFile[];
  readonly base: MemberScan | null;
  readonly head: MemberScan | null;
  readonly files: MemberFile[] | null;
};

type Occurrence = { readonly text: string; readonly own: string | null };

type Span = { readonly start: number; readonly end: number };

export class MemberMarks {
  static readonly TEXT_LIMIT = 2 * 1024 * 1024;

  private constructor(private readonly input: MemberMarksInput) {}

  static of(input: MemberMarksInput): MemberMarks {
    return new MemberMarks(input);
  }

  private static trimTrailingBlank(lines: string[]): string {
    let end = lines.length;

    while (end > 0 && (lines[end - 1] as string).trim() === "") {
      end -= 1;
    }

    return lines.slice(0, end).join("\n");
  }

  private static membersOf(
    repository: MemberScan,
    module: string,
  ): readonly Member[] | null {
    const found = repository.file(module);

    return found === undefined ? null : found.members;
  }

  private static siblingEnd(
    starts: number[],
    line: number,
    endLine: number | undefined,
    parentEnd: number,
  ): number {
    if (endLine !== undefined) {
      return endLine;
    }

    const next = starts
      .filter((start) => start > line)
      .sort((a, b) => a - b)[0];

    return next === undefined ? parentEnd : next - 1;
  }

  private static sliceLines(lines: string[], span: Span): string[] {
    return lines.slice(Math.max(span.start - 1, 0), Math.max(span.end, 0));
  }

  private static bracketEnd(
    lines: string[],
    line: number,
    cap: number,
  ): number {
    let depth = 0;

    for (let n = line; n <= Math.min(cap, lines.length); n += 1) {
      for (const char of lines[n - 1] as string) {
        if (char === "(" || char === "[" || char === "{") {
          depth += 1;
        } else if (char === ")" || char === "]" || char === "}") {
          depth -= 1;
        }
      }

      if (depth <= 0) {
        return n;
      }
    }

    return Math.max(Math.min(cap, lines.length), line);
  }

  private static collect(
    members: readonly Member[],
    lines: string[],
  ): Map<string, Occurrence[]> {
    const result = new Map<string, Occurrence[]>();
    const add = (key: string, occurrence: Occurrence) => {
      result.set(key, [...(result.get(key) ?? []), occurrence]);
    };
    const topStarts = members.flatMap((m) =>
      m.line === undefined ? [] : [m.line],
    );

    for (const member of members) {
      if (member.line === undefined) {
        add(member.name, { text: "", own: null });

        continue;
      }

      const end = MemberMarks.siblingEnd(
        topStarts,
        member.line,
        member.endLine,
        lines.length,
      );
      const span = { start: member.line, end };
      const methods = member.methods ?? [];
      const fields = member.fields ?? [];
      const methodStarts = methods.flatMap((m) =>
        m.line === undefined ? [] : [m.line],
      );
      const siblingStarts = [...methodStarts, ...fields.map((f) => f.line)];
      const cut = new Set<number>();

      for (const method of methods) {
        if (method.line === undefined) {
          add(`${member.name}.${method.name}`, { text: "", own: null });

          continue;
        }

        const methodSpan = {
          start: method.line,
          end: MemberMarks.siblingEnd(
            siblingStarts,
            method.line,
            method.endLine,
            end,
          ),
        };

        for (let n = methodSpan.start; n <= methodSpan.end; n += 1) {
          cut.add(n);
        }

        add(`${member.name}.${method.name}`, {
          text: MemberMarks.trimTrailingBlank(
            MemberMarks.sliceLines(lines, methodSpan),
          ),
          own: null,
        });
      }

      for (const field of fields) {
        const key = `${member.name}#${field.name}`;
        const cap = MemberMarks.siblingEnd(
          siblingStarts,
          field.line,
          undefined,
          end,
        );
        const fieldSpan = {
          start: field.line,
          end: MemberMarks.bracketEnd(lines, field.line, cap),
        };

        for (let n = fieldSpan.start; n <= fieldSpan.end; n += 1) {
          cut.add(n);
        }

        add(key, {
          text: MemberMarks.trimTrailingBlank(
            MemberMarks.sliceLines(lines, fieldSpan),
          ),
          own: null,
        });
      }

      const own: string[] = [];

      for (let n = span.start; n <= span.end; n += 1) {
        if (!cut.has(n) && n - 1 < lines.length) {
          own.push(lines[n - 1] as string);
        }
      }

      add(member.name, {
        text: MemberMarks.trimTrailingBlank(
          MemberMarks.sliceLines(lines, span),
        ),
        own:
          methods.length > 0 || fields.length > 0
            ? MemberMarks.trimTrailingBlank(own)
            : null,
      });
    }

    return result;
  }

  private static joined(occurrences: Occurrence[]): string {
    return occurrences.map((occurrence) => occurrence.text).join("\n\u0000\n");
  }

  private static joinedOwn(occurrences: Occurrence[]): string {
    return occurrences
      .map((occurrence) => occurrence.own ?? "")
      .join("\n\u0000\n");
  }

  private static isMemberKey(key: string): boolean {
    return key.includes(".") || key.includes("#");
  }

  private static linesOf(text: string): string[] {
    return text.split("\n");
  }

  private static compare(
    start: Map<string, Occurrence[]>,
    end: Map<string, Occurrence[]>,
  ): Map<string, MemberMarkKind> {
    const marks = new Map<string, MemberMarkKind>();

    for (const key of end.keys()) {
      if (!start.has(key)) {
        marks.set(key, "added");
      }
    }

    for (const key of start.keys()) {
      if (!end.has(key)) {
        marks.set(key, "removed");
      }
    }

    const keys = [...start.keys()].filter((key) => end.has(key));
    const methods = keys.filter((key) => MemberMarks.isMemberKey(key));
    const parents = keys.filter((key) => !MemberMarks.isMemberKey(key));

    for (const key of methods) {
      if (
        MemberMarks.joined(start.get(key) as Occurrence[]) !==
        MemberMarks.joined(end.get(key) as Occurrence[])
      ) {
        marks.set(key, "modified");
      }
    }

    for (const key of parents) {
      const before = start.get(key) as Occurrence[];
      const after = end.get(key) as Occurrence[];
      const withMethods = [...before, ...after].some((o) => o.own !== null);
      const changed = withMethods
        ? MemberMarks.joinedOwn(before) !== MemberMarks.joinedOwn(after)
        : MemberMarks.joined(before) !== MemberMarks.joined(after);

      if (changed) {
        marks.set(key, "modified");
      }
    }

    return marks;
  }

  byFile(): Map<string, Map<string, MemberMarkKind> | null> {
    const input = this.input;
    const result = new Map<string, Map<string, MemberMarkKind> | null>();
    const modified = input.marked.filter(
      (entry) =>
        (entry.mark === "modified" || entry.mark === "renamed") &&
        entry.box === "current",
    );

    if (modified.length === 0) {
      return result;
    }

    const unknownAll =
      input.base === null || input.head === null || input.files === null;

    for (const entry of modified) {
      if (unknownAll) {
        result.set(entry.id, null);

        continue;
      }

      const file = (input.files ?? []).find((f) => f.path === entry.id);
      const baseId =
        entry.mark === "renamed"
          ? (file?.basePath ?? entry.from ?? entry.id)
          : entry.id;
      const startMembers = MemberMarks.membersOf(
        input.base as MemberScan,
        baseId,
      );
      const endMembers = MemberMarks.membersOf(
        input.head as MemberScan,
        entry.id,
      );

      if (
        file === undefined ||
        file.baseText === null ||
        file.headText === null ||
        file.baseText.length > MemberMarks.TEXT_LIMIT ||
        file.headText.length > MemberMarks.TEXT_LIMIT ||
        startMembers === null ||
        endMembers === null
      ) {
        result.set(entry.id, null);

        continue;
      }

      result.set(
        entry.id,
        MemberMarks.compare(
          MemberMarks.collect(startMembers, MemberMarks.linesOf(file.baseText)),
          MemberMarks.collect(endMembers, MemberMarks.linesOf(file.headText)),
        ),
      );
    }

    return result;
  }
}
