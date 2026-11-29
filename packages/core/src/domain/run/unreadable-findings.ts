import { ANALYSIS_KEY } from "./result-state.js";

export function unreadableFindingsOf(
  stored: ReadonlyArray<{ name: string; status: string }>,
): Set<string> {
  return new Set(
    stored
      .filter((one) => one.status === "invalid" && one.name !== ANALYSIS_KEY)
      .map((one) => one.name),
  );
}
