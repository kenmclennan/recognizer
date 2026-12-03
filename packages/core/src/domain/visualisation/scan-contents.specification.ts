import { InvalidRequest } from "../invalid-request.js";
import { Neighbours } from "../neighbours.js";
import type { Repository } from "../repository.js";
import type { ViewProposedChange } from "./view.entity.js";

export class ScanContents {
  constructor(private readonly repository: Repository) {}

  requireFolder(folder: string): void {
    if (
      !Neighbours.moduleNames(this.repository).some((module) =>
        Neighbours.under(module, folder),
      )
    ) {
      throw new InvalidRequest([`no such folder: ${folder}`]);
    }
  }

  requireModules(modules: readonly string[]): void {
    const known = new Set(Neighbours.moduleNames(this.repository));
    const missing = modules.filter((module) => !known.has(module));

    if (missing.length > 0) {
      throw new InvalidRequest(
        missing.map((module) => `no such file: ${module}`),
      );
    }
  }

  requireScanFor(entry: ViewProposedChange): void {
    if (entry.kind === "changes" || entry.kind === "removed") {
      this.requireModules([entry.module]);
    }
  }
}
