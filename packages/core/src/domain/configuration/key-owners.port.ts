import type { KeySchema } from "./published-keys.value-object.js";

export interface KeyOwners {
  schemas(root?: string): { schema: KeySchema; notAnswering: string[] };
}
