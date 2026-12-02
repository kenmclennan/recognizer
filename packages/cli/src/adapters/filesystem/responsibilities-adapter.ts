import { join } from "node:path";
import {
  InvalidRequest,
  RepositoryRoot,
  Responsibilities,
  ResponsibilitiesDigest,
  type ResponsibilitiesRepository,
  type StampedResponsibilities,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { InputError } from "../../errors.js";
import {
  type ResponsibilityEntry,
  toResponsibility,
  validateResponsibilities,
} from "../../responsibilities.js";
import { readRepositoryText } from "./repository-text.js";

export class ResponsibilitiesAdapter implements ResponsibilitiesRepository {
  constructor(private readonly io: Io) {}

  digest(root: RepositoryRoot): ResponsibilitiesDigest {
    return ResponsibilitiesDigest.of(
      readRepositoryText(this.io, this.responsibilitiesFile(root)).hash,
    );
  }

  read(root: RepositoryRoot): Responsibilities {
    return this.readWithTime(root).responsibilities;
  }

  readWithTime(root: RepositoryRoot): StampedResponsibilities {
    const file = this.responsibilitiesFile(root);
    const held = new Responsibilities();

    if (!this.io.exists(file)) {
      return { responsibilities: held, modifiedAtMs: null };
    }

    const modified = this.io.modified?.(file);

    try {
      const { modules } = validateResponsibilities(
        JSON.parse(this.io.readFile(file)),
      );

      for (const [id, entry] of Object.entries(modules)) {
        held.set(id, toResponsibility(entry));
      }

      return {
        responsibilities: held,
        modifiedAtMs:
          modified === undefined || modified === null
            ? null
            : Math.floor(modified),
      };
    } catch (error) {
      if (error instanceof InputError) {
        throw new InvalidRequest(error.messages);
      }

      if (InvalidRequest.is(error)) {
        throw error;
      }

      throw new InvalidRequest([
        `responsibilities is not valid JSON: ${(error as Error).message}`,
      ]);
    }
  }

  write(root: RepositoryRoot, responsibilities: Responsibilities): void {
    const file = this.responsibilitiesFile(root);
    const temp = `${file}.tmp`;
    const modules: Record<string, ResponsibilityEntry> = {};

    for (const id of responsibilities.ids()) {
      const entry = responsibilities.get(id) as NonNullable<
        ReturnType<Responsibilities["get"]>
      >;

      modules[id] = {
        line: entry.line,
        source_hash: entry.sourceHash,
        describer: [...entry.describer],
        version: entry.version,
      };
    }

    this.io.writeFile(
      temp,
      `${JSON.stringify({ schema_version: 1, modules }, null, 2)}\n`,
    );
    this.io.rename(temp, file);
  }

  private responsibilitiesFile(root: RepositoryRoot): string {
    return join(root.value, RepositoryRoot.FOLDER, "responsibilities.json");
  }
}
