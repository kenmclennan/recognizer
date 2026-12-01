import { InvalidRequest } from "../invalid-request.js";

export interface Responsibility {
  readonly line: string;
  readonly sourceHash: string;
  readonly describer: readonly string[];
  readonly version: string;
}

export type LineStatusReason = "source" | "describer" | "version";

export type LineStatus =
  | { status: "missing" }
  | { status: "current" }
  | { status: "out-of-date"; reasons: LineStatusReason[] };

function versionMatches(
  recorded: string,
  current: string,
  describer: readonly string[],
): boolean {
  if (recorded === current) {
    return true;
  }

  return (
    describer.some((item) => item.includes("{model}")) &&
    recorded.startsWith(`${current}+`)
  );
}

export function lineStatus(
  entry: Responsibility | undefined,
  sourceHash: string,
  describer: readonly string[],
  version: string,
): LineStatus {
  if (entry === undefined) {
    return { status: "missing" };
  }

  const reasons: LineStatusReason[] = [];

  if (entry.sourceHash !== sourceHash) {
    reasons.push("source");
  }

  if (JSON.stringify(entry.describer) !== JSON.stringify(describer)) {
    reasons.push("describer");
  }

  if (!versionMatches(entry.version, version, describer)) {
    reasons.push("version");
  }

  return reasons.length === 0
    ? { status: "current" }
    : { status: "out-of-date", reasons };
}

export class InvalidResponsibility extends InvalidRequest {}

export function makeResponsibility(fields: {
  line: string;
  sourceHash: string;
  describer: readonly string[];
  version: string;
}): Responsibility {
  if (/[\r\n]/.test(fields.line)) {
    throw new InvalidResponsibility(["responsibility line has a line break"]);
  }

  if (fields.line.trim() === "") {
    throw new InvalidResponsibility(["responsibility line is blank"]);
  }

  if (!/^[0-9a-f]{64}$/.test(fields.sourceHash)) {
    throw new InvalidResponsibility([
      "responsibility sourceHash is not 64 lowercase hex characters",
    ]);
  }

  if (fields.describer.length === 0) {
    throw new InvalidResponsibility(["responsibility describer is empty"]);
  }

  if (fields.describer.some((item) => item === "")) {
    throw new InvalidResponsibility([
      "responsibility describer has an empty item",
    ]);
  }

  if (fields.version === "") {
    throw new InvalidResponsibility(["responsibility version is empty"]);
  }

  return {
    line: fields.line,
    sourceHash: fields.sourceHash,
    describer: [...fields.describer],
    version: fields.version,
  };
}
