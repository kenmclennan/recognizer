import { createHash } from "node:crypto";
import {
  InvalidRequest,
  PolicyFile,
  type PolicyPath,
  type PolicyRepository,
  PolicyRule,
  type RepositoryRoot,
} from "../../src/index.js";

export class FakePolicyRepository implements PolicyRepository {
  held: readonly PolicyRule[] | null = [];
  file: PolicyPath | null = null;

  presentValue = false;

  present(): boolean {
    return this.presentValue;
  }

  rules(): readonly PolicyRule[] | null {
    return this.held;
  }

  rulesAt(): readonly PolicyRule[] {
    return this.held ?? [];
  }

  defaultFile(): PolicyPath | null {
    return this.file;
  }

  heldText: string | null = null;
  saves: string[] = [];
  problemsByText = new Map<string, string[]>();

  load(root: RepositoryRoot): PolicyFile {
    const text = this.heldText ?? "";

    return PolicyFile.stored(root, {
      present: this.heldText !== null,
      text,
      hash: createHash("sha256").update(text, "utf8").digest("hex"),
    });
  }

  save(file: PolicyFile): void {
    this.heldText = file.text;
    this.saves.push(file.text);
  }

  problems(file: PolicyFile): string[] {
    return this.problemsByText.get(file.text) ?? [];
  }

  raw: Record<string, unknown> = {};
  refused: string | null = null;

  document(): Record<string, unknown> {
    return this.raw;
  }

  parseDocument(document: Record<string, unknown>): readonly PolicyRule[] {
    if (this.refused !== null) {
      throw new InvalidRequest([this.refused]);
    }

    const list = (value: unknown): unknown[] =>
      Array.isArray(value) ? value : value === undefined ? [] : [value];
    const text = (value: unknown, where: string): string => {
      if (typeof value !== "string" || value.trim() === "") {
        throw new InvalidRequest([`${where} must be a non-empty string`]);
      }

      return value;
    };
    const rules: PolicyRule[] = [];

    for (const glob of list(document.ignore)) {
      rules.push(PolicyRule.of({ type: "ignore", glob: text(glob, "ignore") }));
    }

    for (const glob of list(document.entry)) {
      rules.push(PolicyRule.of({ type: "entry", glob: text(glob, "entry") }));
    }

    for (const entry of list(document.forbid)) {
      const { from, to } = entry as { from: unknown; to: unknown };
      const fromGlobs = list(from).map((glob) => text(glob, "forbid from"));
      const toGlobs = list(to).map((glob) => text(glob, "forbid to"));

      rules.push(
        PolicyRule.of({
          type: "forbid",
          pattern: `${fromGlobs.join(",")} -> ${toGlobs.join(",")}`,
          from: fromGlobs,
          to: toGlobs,
        }),
      );
    }

    return rules;
  }
}
