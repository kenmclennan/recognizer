import {
  InvalidRequest,
  PolicyFile,
  PolicyPath,
  type PolicyRepository,
  type PolicyRule,
  type RepositoryRoot,
} from "@recognizer/core";
import { parse, stringify } from "yaml";
import type { Io } from "../../cli.js";
import { InputError } from "../../errors.js";
import { policyFile } from "./config-files.js";
import { parsePolicy } from "./policy-translator.js";
import { readRepositoryText, saveRepositoryText } from "./repository-text.js";

export class PolicyAdapter implements PolicyRepository {
  constructor(private readonly io: Io) {}

  present(root: RepositoryRoot): boolean {
    return this.io.exists(policyFile(root.value));
  }

  rules(root: RepositoryRoot): readonly PolicyRule[] | null {
    const file = policyFile(root.value);

    if (!this.io.exists(file)) {
      return null;
    }

    return parsePolicy(this.io.readFile(file));
  }

  rulesAt(file: PolicyPath): readonly PolicyRule[] {
    let text: string;

    try {
      text = this.io.readFile(file.value);
    } catch {
      throw new InvalidRequest([`cannot read policy file: ${file.value}`]);
    }

    return parsePolicy(text);
  }

  defaultFile(root: RepositoryRoot): PolicyPath | null {
    const file = policyFile(root.value);

    return this.io.exists(file) ? PolicyPath.of(file) : null;
  }

  document(root: RepositoryRoot): Record<string, unknown> {
    const file = policyFile(root.value);

    if (!this.io.exists(file)) {
      return {};
    }

    const value = this.parsedDocument(file);

    if (value === null || value === undefined) {
      return {};
    }

    if (typeof value !== "object" || Array.isArray(value)) {
      throw new InvalidRequest([`${file} does not hold a policy mapping`]);
    }

    return value as Record<string, unknown>;
  }

  private parsedDocument(file: string): unknown {
    const text = this.io.readFile(file);

    try {
      return parse(text);
    } catch (error) {
      throw new InvalidRequest([
        `${file} is not valid YAML: ${error instanceof Error ? error.message : String(error)}`,
      ]);
    }
  }

  load(root: RepositoryRoot): PolicyFile {
    return PolicyFile.stored(
      root,
      readRepositoryText(this.io, policyFile(root.value)),
    );
  }

  save(file: PolicyFile): void {
    saveRepositoryText(this.io, policyFile(file.root.value), file.text);
  }

  problems(file: PolicyFile): string[] {
    if (file.text.trim() === "") {
      return [];
    }

    try {
      parsePolicy(file.text);

      return [];
    } catch (error) {
      if (error instanceof InputError) {
        return error.messages;
      }

      throw error;
    }
  }

  parseDocument(document: Record<string, unknown>): readonly PolicyRule[] {
    try {
      return parsePolicy(stringify(document));
    } catch (error) {
      throw error instanceof InputError
        ? new InvalidRequest(error.messages)
        : error;
    }
  }
}
