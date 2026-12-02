import type { KeySchema } from "../../../domain/configuration/published-keys.value-object.js";

export type KeySchemaOutcome =
  | { status: "ok"; schema: KeySchema }
  | { status: "not-answering"; lines: string[] };

export interface ReadKeySchema {
  execute(): KeySchemaOutcome;
}
