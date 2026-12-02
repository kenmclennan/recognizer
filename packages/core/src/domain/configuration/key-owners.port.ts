import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { KeySchema } from "./published-keys.value-object.js";

export interface KeyOwners {
  schemas(root?: RepositoryRoot): { schema: KeySchema; notAnswering: string[] };
}
