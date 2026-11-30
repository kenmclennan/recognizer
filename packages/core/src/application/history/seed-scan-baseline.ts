import type { WindowBaselines } from "../../domain/history/window-baselines.js";
import { adoptScanBaseline } from "./adopt-scan-baseline.js";
import type { ScanBaselinePorts } from "./scan-baseline-ports.js";
import { takeScanOrigin } from "./take-scan-origin.js";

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

  const listsAFile = ports.recordedScans
    .read(root)
    .some((scan) => scan.files.length > 0);

  if (!listsAFile) {
    return false;
  }

  takeScanOrigin(ports, baselines, key, root);
  adoptScanBaseline(ports, baselines, key, root);

  return true;
}
