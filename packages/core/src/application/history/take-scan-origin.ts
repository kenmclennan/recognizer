import type { WindowBaselines } from "../../domain/history/window-baselines.js";
import type { Git } from "../../domain/shared/git.port.js";
import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";

export function takeScanOrigin(
  ports: { readonly git: Git },
  baselines: WindowBaselines,
  key: string,
  root: string,
): null {
  const inside = ports.git.insideWorkTree(RepositoryRoot.of(root));

  baselines.entry(key).origin = {
    branch: inside ? ports.git.branch(RepositoryRoot.of(root)) : null,
    commit: inside ? ports.git.commit(RepositoryRoot.of(root)) : null,
  };

  return null;
}
