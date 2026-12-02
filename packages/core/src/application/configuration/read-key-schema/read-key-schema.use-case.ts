import type { KeyOwners } from "../../../domain/configuration/key-owners.port.js";
import type {
  KeySchemaOutcome,
  ReadKeySchema,
} from "./read-key-schema.port.js";

export class ReadKeySchemaUseCase implements ReadKeySchema {
  constructor(private readonly ports: { keyOwners: KeyOwners }) {}

  execute(): KeySchemaOutcome {
    const read = this.ports.keyOwners.schemas();

    return read.notAnswering.length > 0
      ? { status: "not-answering", lines: read.notAnswering }
      : { status: "ok", schema: read.schema };
  }
}
