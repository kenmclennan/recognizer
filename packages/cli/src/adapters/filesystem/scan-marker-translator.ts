import { ScanRun } from "@recognizer/core";
import validate from "../../generated/scan-marker-validator.js";
import type { ScanRunRecord } from "../../scan-marker.js";

export function parseMarker(
  text: string,
  source = "the scan marker",
): ScanRunRecord | null {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `${source} is not JSON: ${(error as Error).message}; remove it, then scan again`,
    );
  }

  const version = (value as { version?: unknown } | null)?.version;

  if (
    typeof version === "number" &&
    Number.isInteger(version) &&
    version >= 1 &&
    version < ScanRun.VERSION
  ) {
    return null;
  }

  if (!validate(value)) {
    throw new Error(
      `${source} does not match the scan marker schema; remove it, then scan again`,
    );
  }

  return value as unknown as ScanRunRecord;
}
