import {
  InvalidRequest,
  Responsibilities,
  type ResponsibilitiesRepository,
  type Responsibility,
  type StampedResponsibilities,
} from "../../src/index.js";

function copyOf(source: Responsibilities): Responsibilities {
  const copy = new Responsibilities();

  for (const id of source.ids()) {
    copy.set(id, source.get(id) as Responsibility);
  }

  return copy;
}

export class FakeResponsibilitiesRepository
  implements ResponsibilitiesRepository
{
  readonly stored = new Map<string, Responsibilities>();
  readonly invalid = new Map<string, string>();
  readonly modified = new Map<string, number>();
  writes = 0;
  textHash = "";

  hash(): string {
    return this.textHash;
  }

  read(root: string): Responsibilities {
    const reason = this.invalid.get(root);

    if (reason !== undefined) {
      throw new InvalidRequest([reason]);
    }

    const held = this.stored.get(root);

    return held === undefined ? new Responsibilities() : copyOf(held);
  }

  readWithTime(root: string): StampedResponsibilities {
    return {
      responsibilities: this.read(root),
      modifiedAtMs: this.modified.get(root) ?? null,
    };
  }

  write(root: string, responsibilities: Responsibilities): void {
    this.writes += 1;
    this.stored.set(root, copyOf(responsibilities));
  }
}
