import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import { KeyEdits } from "./key-edits.value-object.js";
import type { KeyedText, Rewrite } from "./keyed-text.port.js";
import type { PublishedKeys } from "./published-keys.value-object.js";

export class KeyedFile {
  protected constructor(
    readonly root: RepositoryRoot,
    readonly present: boolean,
    readonly text: string,
    readonly hash: string | null,
  ) {}

  edits(keyed: KeyedText, published: PublishedKeys): KeyEdits {
    return KeyEdits.of(keyed, this.text, published);
  }

  plain(keyed: KeyedText): { value: unknown } | { invalid: string } {
    return keyed.plain(this.text);
  }

  rewritten(keyed: KeyedText, rewrites: Rewrite[]): string {
    return keyed.rewrite(this.text, rewrites);
  }

  differsFrom(other: KeyedFile): boolean {
    return this.text !== other.text;
  }

  matches(hash: string): boolean {
    return this.hash === hash;
  }
}
