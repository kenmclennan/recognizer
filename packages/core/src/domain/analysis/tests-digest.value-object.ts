import type { Digest } from "./digest.port.js";
import type { TestHashesRead } from "./test-hashes.port.js";
import { Utf8Key } from "./utf8-key.value-object.js";

type TestsDigestKind = "none" | "digest" | "unreadable";

export class TestsDigest {
  static readonly NONE = new TestsDigest("none", null);

  private constructor(
    readonly kind: TestsDigestKind,
    private readonly text: string | null,
  ) {}

  static of(value: string): TestsDigest {
    return new TestsDigest("digest", value);
  }

  static unreadable(reason: string): TestsDigest {
    return new TestsDigest("unreadable", reason);
  }

  static over(read: TestHashesRead, digest: Digest): TestsDigest {
    if (read.kind === "unreadable") {
      return TestsDigest.unreadable(read.reason);
    }

    const lines = [...read.hashes.keys()]
      .map((key) => Utf8Key.of(key))
      .sort((a, b) => a.compareTo(b))
      .map((key) => `${key.text}\t${read.hashes.get(key.text)}\n`);

    return TestsDigest.of(digest.sha256(lines.join("")));
  }

  value(): string | null {
    return this.kind === "digest" ? this.text : null;
  }

  isUnreadable(): boolean {
    return this.kind === "unreadable";
  }

  unreadableReason(): string | null {
    return this.kind === "unreadable" ? this.text : null;
  }

  notMeasuredReason(): string | null {
    return this.kind === "unreadable"
      ? `test reports could not be read: ${this.text}`
      : null;
  }
}
