import type { KeyOwners } from "../../../domain/configuration/key-owners.port.js";
import { KeySchemas } from "../../../domain/configuration/key-schemas.value-object.js";
import { POLICY_KEYS } from "../../../domain/configuration/policy-keys.value-object.js";
import {
  CORE_KEYS,
  type PublishedKeys,
} from "../../../domain/configuration/published-keys.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export class KeyPublicationService {
  constructor(private readonly owners: KeyOwners) {}

  publishedFor(
    subject: "config" | "policy",
    root?: RepositoryRoot,
  ): PublishedKeys {
    if (subject === "policy") {
      return KeySchemas.of([POLICY_KEYS]).publish("policy");
    }

    const read = this.owners.schemas(root);
    const published = KeySchemas.of([CORE_KEYS, read.schema]).publish("config");

    return read.notAnswering.length === 0
      ? published
      : { ...published, notAnswering: read.notAnswering.join("; ") };
  }
}
