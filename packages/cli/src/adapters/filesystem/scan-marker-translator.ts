import validate from "../../generated/scan-marker-validator.js";
import type { ScanRunRecord } from "../../scan-marker.js";

export function parseMarker(text: string): ScanRunRecord | null {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }

  return validate(value) ? (value as unknown as ScanRunRecord) : null;
}
