import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree } from "./fixture-tree.js";
import { ValueObjectsHoldNoPorts } from "./value-objects-hold-no-ports.js";

const ANALYSIS = "packages/core/src/domain/analysis";

describe("a value object holds no port, so it does no I/O", () => {
  it("reports a value object built over a port, directly or through its own ports interface", () => {
    const root = new FixtureTree({
      [`${ANALYSIS}/digest.port.ts`]:
        "export interface Digest {\n  sha256(text: string): string;\n}\n",
      [`${ANALYSIS}/listing.port.ts`]:
        "export interface Listing {\n  list(): string[];\n}\n",
      [`${ANALYSIS}/tally.value-object.ts`]: [
        'import type { Digest } from "./digest.port.js";',
        'import type { Listing } from "./listing.port.js";',
        "interface TallyPorts {",
        "  readonly listing: Pick<Listing, 'list'>;",
        "}",
        "export class Tally {",
        "  private readonly digest: Digest;",
        "  constructor(private readonly ports: TallyPorts, digest: Digest) {",
        "    this.digest = digest;",
        "  }",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new ValueObjectsHoldNoPorts(root).violations()).toEqual([
      `${ANALYSIS}/tally.value-object.ts: Tally.digest`,
      `${ANALYSIS}/tally.value-object.ts: Tally.digest`,
      `${ANALYSIS}/tally.value-object.ts: Tally.ports`,
    ]);
  });

  it("reports nothing for a port handed to a method, a port file's data type held, or a port held outside a value object", () => {
    const root = new FixtureTree({
      [`${ANALYSIS}/digest.port.ts`]: [
        "export interface Digest {",
        "  sha256(text: string): string;",
        "}",
        "export interface DigestRead {",
        "  readonly text: string;",
        "}",
        "",
      ].join("\n"),
      [`${ANALYSIS}/tally.value-object.ts`]: [
        'import type { Digest, DigestRead } from "./digest.port.js";',
        'import { Key } from "./key.value-object.js";',
        "export class Tally {",
        "  constructor(private readonly key: Key, readonly read: DigestRead) {}",
        "  static over(digest: Digest): Tally {",
        "    return new Tally(new Key(), { text: digest.sha256('') });",
        "  }",
        "}",
        "",
      ].join("\n"),
      [`${ANALYSIS}/key.value-object.ts`]: "export class Key {}\n",
      [`${ANALYSIS}/tally.domain-service.ts`]: [
        'import type { Digest } from "./digest.port.js";',
        "export class TallyService {",
        "  constructor(private readonly digest: Digest) {}",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new ValueObjectsHoldNoPorts(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("value-objects-hold-no-ports", (root) =>
        new ValueObjectsHoldNoPorts(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
