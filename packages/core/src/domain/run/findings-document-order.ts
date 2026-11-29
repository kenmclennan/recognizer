import { ANALYSIS_KEY } from "./result-state.js";

export function findingsDocumentOrderOf(input: {
  structureRan: boolean;
  names: readonly string[];
}): string[] {
  const others = input.names.filter((name) => name !== ANALYSIS_KEY);

  if (input.structureRan && input.names.includes(ANALYSIS_KEY)) {
    return [ANALYSIS_KEY, ...others];
  }

  return others;
}
