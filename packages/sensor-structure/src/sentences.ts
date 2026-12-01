const MEMBER = "evidence.members.0";
const MEASURES = "evidence.measures";
const EDGE = "evidence.edges.0";

function variant(text: string, ...when: Record<string, string>[]) {
  return when.length === 0 ? { text } : { when, text };
}

function has(path: string) {
  return { has: path };
}

function summaryOnly() {
  return { requires: [], parts: [[variant("{summary}")]] };
}

function violation() {
  const several = has("evidence.edges.1");
  const kind = `${EDGE}.kind`;
  const rule = `${EDGE}.rules.0.type`;

  return {
    requires: [`${EDGE}.from`, `${EDGE}.to`],
    parts: [
      [variant("{summary}", several), variant(`{${EDGE}.from|short}`)],
      [
        variant("", several),
        variant(" imports", { path: kind, is: "depends" }),
        variant(` {${kind}}`, has(kind)),
        variant(" imports"),
      ],
      [
        variant("", several),
        variant(` {${EDGE}.to|short}, which the policy forbids`),
      ],
      [
        variant("", several),
        variant(
          `: {${EDGE}.rules.0.from_level} may not use {${EDGE}.rules.0.to_level}`,
          { path: rule, is: "level" },
        ),
        variant(
          `: {${EDGE}.rules.0.from_component} may not use {${EDGE}.rules.0.to_component}`,
          { path: rule, is: "uses" },
        ),
        variant(`: nothing may match {${EDGE}.rules.0.pattern}`, {
          path: rule,
          is: "forbid",
        }),
        variant(""),
      ],
      [variant("", several), variant(".")],
    ],
  };
}

function cycle() {
  return {
    requires: ["evidence.modules.0", "evidence.modules.1"],
    parts: [
      [
        variant("{summary}", has("evidence.modules.2")),
        variant(
          "{evidence.modules.0|short} and {evidence.modules.1|short} import each other.",
        ),
      ],
    ],
  };
}

function orphan() {
  return {
    requires: ["evidence.modules.0"],
    parts: [
      [
        variant("{summary}", has("evidence.test_importers.0")),
        variant(
          "{evidence.modules.0|short} is imported by nothing and is not an entry point; a library can list its public API in warnings.orphan.entry_points.",
        ),
      ],
    ],
  };
}

function longFunction() {
  return {
    requires: [`${MEMBER}.name`, `${MEASURES}.lines`, `${MEASURES}.limit`],
    parts: [
      [
        variant(
          `{${MEMBER}.name} has a {${MEASURES}.lines|num}-line body`,
          has(`${MEASURES}.body_line`),
        ),
        variant(`{${MEMBER}.name} is {${MEASURES}.lines|num} lines`),
      ],
      [variant(`, over the limit of {${MEASURES}.limit|num}.`)],
    ],
  };
}

function complexity() {
  return {
    requires: [`${MEMBER}.name`, `${MEASURES}.complexity`, `${MEASURES}.limit`],
    parts: [
      [
        variant(
          `{${MEMBER}.name} has complexity {${MEASURES}.complexity|num}, over the limit of {${MEASURES}.limit|num}.`,
        ),
      ],
    ],
  };
}

const GROUPS = [
  {
    kind: "rule-violation",
    name: "Breaks the policy",
    means:
      "An import your policy forbids: one layer or component using another it may not, or a file matching a pattern nothing may match.",
    todo: "Remove the import, or change the policy if the dependency is intended.",
    sentence: violation,
  },
  {
    kind: "cycle",
    name: "Import cycle",
    means:
      "Files that import each other in a loop, so none can be understood or changed alone.",
    todo: "Break the loop: move the shared piece out, or invert one import.",
    sentence: cycle,
  },
  {
    kind: "orphan",
    name: "Orphan",
    means:
      "A file no other file imports that is not an entry point. When only test files import it, the card says so.",
    todo: "If it is dead, delete it. If only tests use it, move it next to them. If a tool or user runs it, list it under entry points.",
    sentence: orphan,
  },
  {
    kind: "unused_exports",
    name: "Unused exports",
    means:
      "A file exports names that no other file imports. A name only a test file imports still counts as unused.",
    todo: "Remove the export, or keep it if code outside this repository uses it.",
    sentence: summaryOnly,
  },
  {
    kind: "private_imports",
    name: "Private imports",
    means:
      "A file imports names another file marks private. This reaches past the file's interface, which is all importers may depend on (information hiding, Parnas, 1972).",
    todo: "Check whether the name is meant to be public.",
    sentence: summaryOnly,
  },
  {
    kind: "long_function",
    name: "Long functions",
    means:
      "A function or method has a body of more than the limit (20 lines by default), not counting its signature, the length a function should hardly ever reach (Martin, Clean Code, 2008, chapter 3).",
    todo: "Check whether it does more than one thing.",
    sentence: longFunction,
  },
  {
    kind: "complexity",
    name: "Complexity",
    means:
      "A function or method has more branch paths than the limit (10 by default), the upper bound proposed for a function that can still be tested and understood (McCabe, A Complexity Measure, 1976, page 314).",
    todo: "Split it where its branches serve separate purposes, or simplify the conditions.",
    sentence: complexity,
  },
  {
    kind: "duplication",
    name: "Duplicated code",
    means:
      "The same structure written more than once; a fix in one copy can miss the others.",
    todo: "Extract the shared part once the copies are truly the same, largest first.",
    sentence: summaryOnly,
  },
];

export function findingEntries() {
  return GROUPS.map((group) => ({
    kind: group.kind,
    group: { name: group.name, means: group.means, todo: group.todo },
    help: group.means,
    sentence: group.sentence(),
  }));
}
