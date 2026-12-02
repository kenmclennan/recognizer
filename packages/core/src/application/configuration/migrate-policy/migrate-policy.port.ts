export type MigratePolicyOutcome =
  | { status: "migrated"; changes: string[] }
  | { status: "unchanged" }
  | { status: "missing"; reason: string }
  | { status: "refused"; messages: string[] };

export interface MigratePolicy {
  execute(request: { root: string }): MigratePolicyOutcome;
}
