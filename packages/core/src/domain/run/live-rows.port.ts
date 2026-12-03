import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { LiveRowFacts } from "./settled-missed-modules.value-object.js";

export interface LiveRows {
  facts(root: RepositoryRoot): LiveRowFacts;
}

export class NoLiveRows implements LiveRows {
  facts(): LiveRowFacts {
    return { run: null, outcomes: {}, rows: {} };
  }
}
