export interface CoreFindingGroup {
  key: string;
  name: string;
  means: string;
  todo: string;
  owner?: string;
}

export const CORE_FINDING_GROUPS: readonly CoreFindingGroup[] = [
  {
    key: "kind:rule-violation",
    name: "Breaks the policy",
    means:
      "An import your policy forbids: one layer or component using another it may not, or a file matching a pattern nothing may match.",
    todo: "Remove the import, or change the policy if the dependency is intended.",
  },
  {
    key: "kind:cycle",
    name: "Import cycle",
    means:
      "Files that import each other in a loop, so none can be understood or changed alone.",
    todo: "Break the loop: move the shared piece out, or invert one import.",
  },
  {
    key: "kind:orphan",
    name: "Orphan",
    means:
      "A file no other file imports that is not an entry point. When only test files import it, the card says so.",
    todo: "If it is dead, delete it. If only tests use it, move it next to them. If a tool or user runs it, list it under entry points.",
  },
  {
    key: "kind:unused_exports",
    name: "Unused exports",
    means:
      "A file exports names that no other file imports. A name only a test file imports still counts as unused.",
    todo: "Remove the export, or keep it if code outside this repository uses it.",
  },
  {
    key: "kind:private_imports",
    name: "Private imports",
    means:
      "A file imports names another file marks private. This reaches past the file's interface, which is all importers may depend on (information hiding, Parnas, 1972).",
    todo: "Check whether the name is meant to be public.",
  },
  {
    key: "kind:long_function",
    name: "Long functions",
    means:
      "A function or method has a body of more than the limit (20 lines by default), not counting its signature, the length a function should hardly ever reach (Martin, Clean Code, 2008, chapter 3).",
    todo: "Check whether it does more than one thing.",
  },
  {
    key: "kind:complexity",
    name: "Complexity",
    means:
      "A function or method has more branch paths than the limit (10 by default), the upper bound proposed for a function that can still be tested and understood (McCabe, A Complexity Measure, 1976, page 314).",
    todo: "Split it where its branches serve separate purposes, or simplify the conditions.",
  },
  {
    key: "kind:duplication",
    owner: "duplication",
    name: "Duplicated code",
    means:
      "The same structure written more than once; a fix in one copy can miss the others.",
    todo: "Extract the shared part once the copies are truly the same, largest first.",
  },
];

export function findingGroupKey(pattern: string): string {
  const fixed: string[] = [];

  for (const segment of pattern.split(".")) {
    if (segment.startsWith("<")) {
      break;
    }

    fixed.push(segment);
  }

  return `kind:${fixed.join(".")}`;
}
