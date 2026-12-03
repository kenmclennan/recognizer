import {
  InvalidRequest,
  type RepositoryRoot,
  Responsibilities,
  ResponsibilitiesDigest,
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

  digest(): ResponsibilitiesDigest {
    return ResponsibilitiesDigest.of(this.textHash);
  }

  read(root: RepositoryRoot): Responsibilities {
    const reason = this.invalid.get(root.value);

    if (reason !== undefined) {
      throw new InvalidRequest([reason]);
    }

    const held = this.stored.get(root.value);

    return held === undefined ? new Responsibilities() : copyOf(held);
  }

  readWithTime(root: RepositoryRoot): StampedResponsibilities {
    return {
      responsibilities: this.read(root),
      modifiedAtMs: this.modified.get(root.value) ?? null,
    };
  }

  write(root: RepositoryRoot, responsibilities: Responsibilities): void {
    this.writes += 1;
    this.stored.set(root.value, copyOf(responsibilities));
  }
}
