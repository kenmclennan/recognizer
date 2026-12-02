import type { PolicyEditPorts } from "../../../domain/configuration/configuration-ports.port.js";
import { MISSING_POLICY } from "../../../domain/configuration/key-edits.value-object.js";
import type { Rewrite } from "../../../domain/configuration/keyed-text.port.js";
import { PolicyDocument } from "../../../domain/configuration/policy-document.entity.js";
import { RetiredKeys } from "../../../domain/configuration/retired-keys.specification.js";
import { RetiredPolicy } from "../../../domain/configuration/retired-policy.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  MigratePolicy,
  MigratePolicyOutcome,
} from "./migrate-policy.port.js";

export class MigratePolicyUseCase implements MigratePolicy {
  constructor(private readonly ports: PolicyEditPorts) {}

  private isMapping(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  execute({ root }: { root: RepositoryRoot }): MigratePolicyOutcome {
    const ports = this.ports;

    const current = ports.policy.load(root);

    if (!current.present) {
      return { status: "missing", reason: MISSING_POLICY };
    }

    const read = current.plain(ports.keyedText);

    if ("invalid" in read) {
      return {
        status: "refused",
        messages: [PolicyDocument.policyNotYamlMessage(read.invalid)],
      };
    }

    const raw = read.value;

    if (!this.isMapping(raw)) {
      return { status: "unchanged" };
    }

    const present = RetiredKeys.standard().policyKeysIn(Object.keys(raw));

    if (present.length === 0) {
      return { status: "unchanged" };
    }

    const retired = RetiredPolicy.read(raw);

    if (Array.isArray(retired)) {
      return { status: "refused", messages: retired };
    }

    const rules = retired.migratedRules();
    const paths = retired.literalPaths();

    const rewrites: Rewrite[] = [
      { op: "fold-into-list", from: "components", list: "entry", items: paths },
      { op: "remove-key", name: "levels" },
      { op: "remove-key", name: "uses" },
      { op: "remove-key", name: "foreign" },
      ...(rules.length > 0
        ? [{ op: "append-rules", name: "forbid", rules } satisfies Rewrite]
        : []),
      { op: "keep-header" },
    ];

    ports.policy.save(
      current.withText(current.rewritten(ports.keyedText, rewrites)),
    );

    return {
      status: "migrated",
      changes: [
        `removed ${present.join(", ")}`,
        ...(paths.length > 0 ? [`entry: ${paths.join(", ")}`] : []),
        ...rules.map(
          (rule) => `forbid: ${rule.from.join(", ")} -> ${rule.to.join(", ")}`,
        ),
      ],
    };
  }
}
