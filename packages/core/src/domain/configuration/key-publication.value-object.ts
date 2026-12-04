import { KeySchemas } from "./key-schemas.value-object.js";
import { PolicyKeys } from "./policy-keys.value-object.js";
import {
  CoreKeys,
  type KeySchema,
  type PublishedKeys,
} from "./published-keys.value-object.js";

export class KeyPublication {
  private constructor(
    private readonly subject: "config" | "policy",
    private readonly schemas: readonly KeySchema[],
    private readonly notAnswering: readonly string[],
  ) {}

  static ofPolicy(): KeyPublication {
    return new KeyPublication("policy", [new PolicyKeys().schema()], []);
  }

  static ofConfig(owned: {
    schema: KeySchema;
    notAnswering: string[];
  }): KeyPublication {
    return new KeyPublication(
      "config",
      [new CoreKeys().schema(), owned.schema],
      owned.notAnswering,
    );
  }

  published(): PublishedKeys {
    const published = KeySchemas.of(this.schemas).publish(this.subject);

    return this.notAnswering.length === 0
      ? published
      : { ...published, notAnswering: this.notAnswering.join("; ") };
  }
}
