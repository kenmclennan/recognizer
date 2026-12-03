import { createHash } from "node:crypto";
import {
  PolicyFile,
  type PolicyPath,
  type PolicyRepository,
  type PolicyRule,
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
}
