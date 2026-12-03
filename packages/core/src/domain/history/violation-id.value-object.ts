import { ViolatedRuleText } from "../analysis/finding-text.value-object.js";
import type { Violation } from "../analysis/violation.entity.js";
import type { Identity } from "./baseline-entry.value-object.js";

export class ViolationId {
  static readonly KINDS: ReadonlySet<string> = new Set([
    "depends",
    "inherits",
    "implements",
  ]);
  private static readonly PREFIX = "rule-violation:";

  private constructor(readonly value: string) {}

  static of(text: string): ViolationId {
    return new ViolationId(text);
  }

  static ofViolation(violation: Pick<Violation, "file" | "rule">): ViolationId {
    return new ViolationId(
      `${ViolationId.PREFIX}${new ViolatedRuleText(violation.rule).text()}:${violation.file}`,
    );
  }

  static ofEdge(identity: Identity): ViolationId {
    return new ViolationId(
      `${ViolationId.PREFIX}${identity.kind}:${identity.from}->${identity.to}`,
    );
  }

  identity(): Identity | null {
    if (!this.value.startsWith(ViolationId.PREFIX)) {
      return null;
    }

    const rest = this.value.slice(ViolationId.PREFIX.length);
    const colon = rest.indexOf(":");
    const kind = rest.slice(0, colon);
    const modules = rest.slice(colon + 1);
    const arrow = modules.indexOf("->");

    if (colon < 0 || arrow < 0 || !ViolationId.KINDS.has(kind)) {
      return null;
    }

    return {
      from: modules.slice(0, arrow),
      to: modules.slice(arrow + 2),
      kind,
    };
  }

  toString(): string {
    return this.value;
  }
}
