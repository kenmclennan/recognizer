import { join } from "node:path";
import {
  InvalidRequest,
  RepositoryRoot,
  Responsibilities,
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

function responsibilitiesFile(root: string): string {
  return join(root, RepositoryRoot.FOLDER, "responsibilities.json");
}

export class ResponsibilitiesAdapter implements ResponsibilitiesRepository {
  constructor(private readonly io: Io) {}

  hash(root: string): string {
    return readRepositoryText(this.io, responsibilitiesFile(root)).hash;
  }

  read(root: string): Responsibilities {
    return this.readWithTime(root).responsibilities;
  }

  readWithTime(root: string): StampedResponsibilities {
    const file = responsibilitiesFile(root);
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

  write(root: string, responsibilities: Responsibilities): void {
    const file = responsibilitiesFile(root);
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
}
