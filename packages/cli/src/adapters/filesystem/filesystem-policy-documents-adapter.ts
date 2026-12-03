import type {
  PolicyDocumentRead,
  PolicyDocuments,
  RepositoryRoot,
} from "@recognizer/core";
import { parse } from "yaml";
import type { Io } from "../../cli.js";
import { policyFile } from "./config-files.js";

export class PolicyDocumentsAdapter implements PolicyDocuments {
  constructor(private readonly io: Io) {}

  read(root: RepositoryRoot): PolicyDocumentRead {
    const file = policyFile(root.value);

    if (!this.io.exists(file)) {
      return { ok: true, document: {} };
    }

    let text: string;

    try {
      text = this.io.readFile(file);
    } catch (error) {
      return {
        ok: false,
        reason: `cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    let value: unknown;

    try {
      value = parse(text);
    } catch (error) {
      return {
        ok: false,
        reason: `${file} is not valid YAML: ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    if (value === null || value === undefined) {
      return { ok: true, document: {} };
    }

    if (typeof value !== "object" || Array.isArray(value)) {
      return { ok: false, reason: `${file} does not hold a policy mapping` };
    }

    return { ok: true, document: value as Record<string, unknown> };
  }
}
