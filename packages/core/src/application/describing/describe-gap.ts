import {
  lineStatus,
  type Responsibility,
} from "../../domain/describing/responsibility.js";
import type { LineKind } from "../../domain/scan-plan.js";

export function lineKindOf(
  entry: Responsibility | undefined,
  hash: string | undefined,
  describer: { command: readonly string[]; version: string },
): "current" | "out-of-date" | "missing" {
  if (entry === undefined) {
    return "missing";
  }

  if (hash === undefined) {
    return "out-of-date";
  }

  return lineStatus(entry, hash, describer.command, describer.version)
    .status === "current"
    ? "current"
    : "out-of-date";
}

export function describeGap(
  kindOf: (id: string) => LineKind,
  modules: string[],
): { stale: string[]; described: number } {
  const stale: string[] = [];
  let described = 0;

  for (const id of modules) {
    const kind = kindOf(id);

    if (kind === "current" || kind === "out-of-date") {
      described += 1;
    }

    if (kind === "out-of-date" || kind === "missing") {
      stale.push(id);
    }
  }

  return { stale, described };
}
