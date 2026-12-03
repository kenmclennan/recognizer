import type { TestsDigest } from "../analysis/tests-digest.value-object.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export interface CurrentTests {
  digest(root: RepositoryRoot): TestsDigest;
}
