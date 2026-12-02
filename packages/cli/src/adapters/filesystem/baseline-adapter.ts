import {
  Baseline,
  BaselineDigest,
  type BaselineRepository,
  RepositoryRoot,
} from "@recognizer/core";
import { parseBaseline, serialiseBaseline } from "../../baseline-document.js";
import type { Io } from "../../cli.js";
import { InputError } from "../../errors.js";
import { readRepositoryText } from "./repository-text.js";

export { parseBaseline, serialiseBaseline };

export const BASELINE_RELATIVE = `${RepositoryRoot.FOLDER}/baselines/violations.json`;

export function baselineFile(root: string): string {
  return `${root.replace(/\/+$/, "")}/${BASELINE_RELATIVE}`;
}

export class BaselineUnreadable extends InputError {
  readonly reason: string;

  constructor(path: string, reason: string) {
    super([`cannot read baseline file: ${path}`]);
    this.name = "BaselineUnreadable";
    this.reason = reason;
  }
}

export class BaselineAdapter implements BaselineRepository {
  constructor(
    private readonly io: Io,
    private readonly file: string | null = null,
  ) {}

  load(root: RepositoryRoot): Baseline {
    const location = this.locationOf(root);

    if (!this.io.exists(location)) {
      return Baseline.absent(location);
    }

    let text: string;

    try {
      text = this.io.readFile(location);
    } catch (error) {
      throw new BaselineUnreadable(location, (error as Error).message);
    }

    return Baseline.stored(location, parseBaseline(text));
  }

  save(root: RepositoryRoot, baseline: Baseline): void {
    this.io.writeFile(
      this.locationOf(root),
      serialiseBaseline([...baseline.entries]),
    );
  }

  digest(root: RepositoryRoot): BaselineDigest {
    return BaselineDigest.of(
      readRepositoryText(this.io, this.locationOf(root)).hash,
    );
  }

  private locationOf(root: RepositoryRoot): string {
    return this.file ?? baselineFile(root.value);
  }
}
