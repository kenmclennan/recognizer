import type { RepositoryRoot, SourceFiles } from "../../src/index.js";

export class FakeSourceFiles implements SourceFiles {
  readonly files = new Map<string, string>();
  readonly hashes = new Map<string, string>();
  readonly calls: string[] = [];

  readBytes(root: RepositoryRoot, path: string): Uint8Array {
    this.calls.push(`readBytes ${path}`);

    const text = this.files.get(`${root.value}/${path}`);

    if (text === undefined) {
      throw new Error(`no file ${path}`);
    }

    return new TextEncoder().encode(text);
  }

  hashOf(root: RepositoryRoot, path: string): string | null {
    this.calls.push(`hashOf ${path}`);

    return this.hashes.get(`${root.value}/${path}`) ?? null;
  }

  readText(root: RepositoryRoot, path: string): string | null {
    return this.files.get(`${root.value}/${path}`) ?? null;
  }
}
