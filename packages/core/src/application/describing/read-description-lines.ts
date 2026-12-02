import { InvalidRequest } from "../../domain/invalid-request.js";
import type { DescriptionLines } from "../../domain/run/description-lines.js";
import { lineKindOf } from "./describe-gap.js";
import { requireValidConfig } from "./internal/valid-config.js";
import type { ResponsibilityStatePorts } from "./read-responsibility-states.js";

export function readDescriptionLines(
  ports: ResponsibilityStatePorts,
  root: string,
): DescriptionLines {
  try {
    requireValidConfig(ports.config, root);

    const describer = ports.describer.locate(root).describer;

    if (describer === null) {
      return { kind: "unread" };
    }

    const stamped = ports.responsibilities.readWithTime(root);
    const structure = ports.structure.read(root);
    const hashes = structure.scannedHashes();
    const modules = structure.files.map(({ path }) => path);
    const lines = stamped.responsibilities;
    const described: string[] = [];
    const stale: string[] = [];

    for (const id of modules) {
      const kind = lineKindOf(lines.get(id), hashes.get(id), describer);

      if (kind !== "missing") {
        described.push(id);
      }

      if (kind !== "current") {
        stale.push(id);
      }
    }

    return {
      kind: "read",
      at: stamped.modifiedAtMs,
      described,
      stale,
    };
  } catch (error) {
    if (!InvalidRequest.is(error)) {
      throw error;
    }

    return { kind: "unread" };
  }
}
