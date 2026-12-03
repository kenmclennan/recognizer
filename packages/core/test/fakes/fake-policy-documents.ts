import type {
  PolicyDocumentRead,
  PolicyDocuments,
  RepositoryRoot,
} from "../../src/index.js";

export class FakePolicyDocuments implements PolicyDocuments {
  private readonly held = new Map<string, PolicyDocumentRead>();

  hold(root: RepositoryRoot, document: Record<string, unknown>): void {
    this.held.set(root.value, { ok: true, document });
  }

  fail(root: RepositoryRoot, reason: string): void {
    this.held.set(root.value, { ok: false, reason });
  }

  read(root: RepositoryRoot): PolicyDocumentRead {
    return this.held.get(root.value) ?? { ok: true, document: {} };
  }
}
