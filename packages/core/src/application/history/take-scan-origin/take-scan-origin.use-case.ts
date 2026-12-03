import type { ScanWindowRepository } from "../../../domain/history/scan-window.repository.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { TakeScanOrigin } from "./take-scan-origin.port.js";

export class TakeScanOriginUseCase implements TakeScanOrigin {
  constructor(
    private readonly git: Git,
    private readonly windows: ScanWindowRepository<RepositoryRoot>,
  ) {}

  execute(root: RepositoryRoot): null {
    const inside = this.git.insideWorkTree(root);

    this.windows.put(
      root,
      this.windows.get(root).withOrigin({
        branch: inside ? this.git.branch(root) : null,
        commit: inside ? this.git.commit(root) : null,
      }),
    );

    return null;
  }
}
