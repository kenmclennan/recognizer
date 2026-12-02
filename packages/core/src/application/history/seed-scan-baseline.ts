import type { RecordedScan } from "../../domain/history/recorded-scan-repository.js";
import type { WindowBaselines } from "../../domain/history/window-baselines.js";
import { adoptScanBaseline } from "./adopt-scan-baseline.js";
import type { ScanBaselinePorts } from "./scan-baseline-ports.js";
import { takeScanOrigin } from "./take-scan-origin.js";

function scannedCommit(scans: readonly RecordedScan[]): string | null {
  const commits = new Set(scans.map((scan) => scan.commit ?? null));
  const [only] = [...commits];

  return commits.size === 1 && only !== undefined ? only : null;
}

export function seedScanBaseline(
  ports: ScanBaselinePorts,
  baselines: WindowBaselines,
  key: string,
  root: string,
): boolean {
  const state = baselines.peek(key);

  if (
    state !== undefined &&
    (state.baseline !== null || state.origin !== null)
  ) {
    return false;
  }

  const listing = ports.recordedScans
    .read(root)
    .filter((scan) => scan.files.length > 0);

  if (listing.length === 0) {
    return false;
  }

  takeScanOrigin(ports, baselines, key, root);

  const entry = baselines.entry(key);
  const commit = scannedCommit(listing);

  if (commit !== null && entry.origin?.commit != null) {
    entry.origin = { branch: entry.origin.branch, commit };
  }

  adoptScanBaseline(ports, baselines, key, root);

  return true;
}
