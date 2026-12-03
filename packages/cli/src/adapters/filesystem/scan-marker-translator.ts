import validate from "../../generated/scan-marker-validator.js";
import type { ScanRunRecord } from "../../scan-marker.js";

export function parseMarker(
  text: string,
  source = "the scan marker",
): ScanRunRecord {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`${source} is not JSON: ${(error as Error).message}`);
  }

  if (!validate(value)) {
    throw new Error(`${source} does not match the scan marker schema`);
  }

  return value as unknown as ScanRunRecord;
}
