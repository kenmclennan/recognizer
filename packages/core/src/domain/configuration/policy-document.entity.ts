import { PolicyRule } from "../analysis/policy-rule.value-object.js";
import { PolicyGlobs } from "./policy-globs.value-object.js";
import {
  RETIRED_POLICY_KEYS,
  RetiredKeys,
} from "./retired-keys.specification.js";

export type PolicyRead =
  | { ok: true; rules: PolicyRule[] }
  | { ok: false; messages: string[] };

const SIDES: readonly string[] = "from to".split(" ");

const ALLOWED_POLICY_KEYS: readonly string[] = ["forbid", "ignore", "entry"];

export class PolicyDocument {
  private constructor(private readonly document: unknown) {}

  static of(document: unknown): PolicyDocument {
    return new PolicyDocument(document);
  }

  private static isPlainObject(
    value: unknown,
  ): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  static policyNotYamlMessage(detail: string): string {
    return `policy is not valid YAML: ${detail}`;
  }

  static retiredPolicyKeyMessage(key: string): string {
    return `policy: "${key}" is retired; run recognizer doctor for the migration`;
  }

  static isRetiredPolicyKeyMessage(line: string): boolean {
    return RETIRED_POLICY_KEYS.some(
      (key) => line === PolicyDocument.retiredPolicyKeyMessage(key),
    );
  }

  private static readForbidEntry(
    entry: unknown,
    errors: string[],
  ): PolicyRule | null {
    if (PolicyDocument.isPlainObject(entry)) {
      return PolicyDocument.readForbidMapping(entry, errors);
    }

    if (typeof entry !== "string") {
      errors.push("forbid: every entry must be a string or a from/to mapping");

      return null;
    }

    const at = entry.indexOf(" -> ");

    if (at < 0) {
      errors.push(
        `forbid: "${entry}" must look like "<from-glob> -> <to-glob>"`,
      );

      return null;
    }

    const from = entry.slice(0, at).trim();
    const to = entry.slice(at + 4).trim();

    if (from === "" || to === "") {
      errors.push(`forbid: "${entry}" has an empty glob`);

      return null;
    }

    return PolicyRule.of({
      type: "forbid",
      pattern: entry,
      from: [from],
      to: [to],
    });
  }

  private static readForbidMapping(
    entry: Record<string, unknown>,
    errors: string[],
  ): PolicyRule | null {
    const shown = JSON.stringify(entry);
    const keys = Object.keys(entry);

    if (keys.length !== 2 || !SIDES.every((side) => keys.includes(side))) {
      errors.push(
        `forbid: ${shown} must have exactly the keys "${SIDES.join(`" and "`)}"`,
      );

      return null;
    }

    const sides: string[][] = [];

    for (const side of SIDES) {
      const value = entry[side];

      if (Array.isArray(value) && value.length === 0) {
        errors.push(`forbid: ${shown} has an empty "${side}" list`);

        return null;
      }

      const before = errors.length;
      const globs = PolicyGlobs.of(value, `forbid ${shown} ${side}`).read(
        errors,
      );

      if (errors.length > before) {
        return null;
      }

      sides.push(globs);
    }

    const [from, to] = sides as [string[], string[]];

    return PolicyRule.of({
      type: "forbid",
      pattern: `${from.join(", ")} -> ${to.join(", ")}`,
      from,
      to,
    });
  }

  private static readGlobSection(
    value: unknown,
    name: string,
    errors: string[],
  ): string[] {
    if (value === undefined) {
      return [];
    }

    if (!Array.isArray(value)) {
      errors.push(`${name}: must be a list of globs`);

      return [];
    }

    return PolicyGlobs.of(value, name).read(errors);
  }

  read(): PolicyRead {
    const document = this.document;

    if (!PolicyDocument.isPlainObject(document)) {
      return { ok: false, messages: ["policy must be a YAML mapping"] };
    }

    const errors: string[] = [];
    const retired = RetiredKeys.standard().policyKeysIn(Object.keys(document));

    for (const key of Object.keys(document)) {
      if (retired.includes(key)) {
        errors.push(PolicyDocument.retiredPolicyKeyMessage(key));
      } else if (!ALLOWED_POLICY_KEYS.includes(key)) {
        errors.push(`policy: unknown key "${key}"`);
      }
    }

    const forbid: PolicyRule[] = [];

    if (document.forbid !== undefined) {
      if (!Array.isArray(document.forbid)) {
        errors.push("forbid: must be a list");
      } else {
        for (const entry of document.forbid) {
          const rule = PolicyDocument.readForbidEntry(entry, errors);

          if (rule) {
            forbid.push(rule);
          }
        }
      }
    }

    const ignore = PolicyDocument.readGlobSection(
      document.ignore,
      "ignore",
      errors,
    );
    const entry = PolicyDocument.readGlobSection(
      document.entry,
      "entry",
      errors,
    );

    if (errors.length > 0) {
      return { ok: false, messages: errors };
    }

    return {
      ok: true,
      rules: [
        ...forbid,
        ...ignore.map(
          (glob): PolicyRule => PolicyRule.of({ type: "ignore", glob }),
        ),
        ...entry.map(
          (glob): PolicyRule => PolicyRule.of({ type: "entry", glob }),
        ),
      ],
    };
  }
}
