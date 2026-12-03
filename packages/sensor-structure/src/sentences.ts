import {
  type FindingEntry,
  FindingSentence,
  type SentenceRecord,
} from "@recognizer/core";

const MEMBER = "evidence.members.0";
const MEASURES = "evidence.measures";

function variant(text: string, ...when: object[]) {
  return when.length === 0 ? { text } : { when, text };
}

function has(path: string) {
  return { has: path };
}

const EDGES = "evidence.edges";
const MEMBERS = "evidence.members";
const MODULES = "evidence.modules";
const TESTERS = "evidence.test_importers";
const MARKED = `${MEMBERS}.?test_files`;
const HINT =
  "a library can list its public API in warnings.orphan.entry_points.";

function same(expression: string, total: string) {
  return [
    { left: `${expression}|distinct`, op: "eq", value: 1 },
    { left: `${expression}|count`, op: "eq", right: total },
  ];
}

function violation() {
  const several = has(`${EDGES}.1`);
  const kind = `${EDGES}.0.kind`;
  const rule = `${EDGES}.0.rules.0`;
  const type = { path: `${rule}.type` };
  const edges = `${EDGES}|count`;

  return {
    requires: [`${EDGES}.0.from`, `${EDGES}.0.to`],
    parts: [
      [variant(`{${EDGES}.0.from|short}`)],
      [
        variant(" imports", { path: kind, is: "depends" }),
        variant(` {${kind}}`, ...same(`${EDGES}.*.kind`, edges), has(kind)),
        variant(" imports"),
      ],
      [
        variant(` {${edges}} files`, several),
        variant(` {${EDGES}.0.to|short}`),
      ],
      [
        variant(` from {${rule}.to_level}`, several, { ...type, is: "level" }),
        variant(` from {${rule}.to_component}`, several, {
          ...type,
          is: "uses",
        }),
        variant(""),
      ],
      [variant(", which the policy forbids")],
      [
        variant(`: {${rule}.from_level} may not use {${rule}.to_level}`, {
          ...type,
          is: "level",
        }),
        variant(
          `: {${rule}.from_component} may not use {${rule}.to_component}`,
          {
            ...type,
            is: "uses",
          },
        ),
        variant(`: nothing may match {${rule}.pattern}`, {
          ...type,
          is: "forbid",
        }),
        variant(""),
      ],
      [variant(".")],
    ],
  };
}

function cycle() {
  return {
    requires: [`${MODULES}.0`, `${MODULES}.1`],
    parts: [
      [
        variant(
          `{${MODULES}|short|join:, : and } form a cycle of {${MODULES}|count}.`,
          has(`${MODULES}.2`),
        ),
        variant(
          `{${MODULES}.0|short} and {${MODULES}.1|short} import each other.`,
        ),
      ],
    ],
  };
}

function orphan() {
  const tests = `${TESTERS}|count`;

  return {
    requires: [`${MODULES}.0`],
    parts: [
      [
        variant(
          `{${MODULES}.0|short} is imported only by {${tests}} test {${tests}|plural:file:files} and is not an entry point; if it only supports tests, move it next to {${tests}|plural:it:them}; ${HINT}`,
          has(`${TESTERS}.0`),
        ),
        variant(
          `{${MODULES}.0|short} is imported by nothing and is not an entry point; ${HINT}`,
        ),
      ],
    ],
  };
}

function unusedExports() {
  const count = `${MEMBERS}|count`;
  const marked = `${MARKED}|count`;

  return {
    requires: [`${MODULES}.0`, `${MEMBERS}.0.name`],
    parts: [
      [
        variant(
          `{${MODULES}.0|short} exports {${count}} {${count}|plural:name:names} no other file imports: {${MEMBERS}.*.name|join:, }.`,
        ),
      ],
      [
        variant(
          ` Only tests import {${MARKED}.name|join:, }: if nothing outside the repository uses {${marked}|plural:it:them}, delete {${marked}|plural:it:them} with {${marked}|plural:its:their} tests; ${HINT}`,
          has(MARKED),
        ),
        variant(""),
      ],
    ],
  };
}

function privateImports() {
  const count = `${MEMBERS}|count`;
  const owners = `${MEMBERS}.*.module|distinct`;

  return {
    requires: [`${MODULES}.0`, `${MEMBERS}.0.module`],
    parts: [
      [
        variant(
          `{${MODULES}.0|short} imports {${count}} private {${count}|plural:name:names} from {${owners}} {${owners}|plural:file:files}.`,
        ),
      ],
    ],
  };
}

function located(index: number) {
  return `{${MEMBERS}.${index}.name} in {${MEMBERS}.${index}.module|short}`;
}

function duplication() {
  const count = `${MEMBERS}|count`;
  const names = `${MEMBERS}.*.name|before-last:.`;

  return {
    requires: [`${MEMBERS}.0`, `${MEMBERS}.1`],
    parts: [
      [
        variant(
          `{${count}} methods of {${MEMBERS}.0.name|before-last:.} repeat one structure`,
          has(`${MEMBERS}.2`),
          ...same(`${MEMBERS}.*.file`, count),
          ...same(names, count),
        ),
        variant(
          `{${count}} functions repeat one structure: ${located(0)}, ${located(1)}, ${located(2)} and {${count}|minus:3} more`,
          has(`${MEMBERS}.3`),
        ),
        variant(
          `{${count}} functions repeat one structure: ${located(0)}, ${located(1)} and ${located(2)}`,
          has(`${MEMBERS}.2`),
        ),
        variant(`${located(0)} repeats the structure of ${located(1)}`),
      ],
      [
        variant(
          ` ({${MEMBERS}.*.lines|span|max} lines)`,
          has(`${MEMBERS}.*.lines`),
        ),
        variant(""),
      ],
      [variant(".")],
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
    sentence: unusedExports,
  },
  {
    kind: "private_imports",
    name: "Private imports",
    means:
      "A file imports names another file marks private. This reaches past the file's interface, which is all importers may depend on (information hiding, Parnas, 1972).",
    todo: "Check whether the name is meant to be public.",
    sentence: privateImports,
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
    sentence: duplication,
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

export function declaredSentenceOf(record: SentenceRecord): string {
  const entry = (findingEntries() as FindingEntry[]).find(
    (candidate) => candidate.kind === record.kind,
  );

  return entry === undefined
    ? record.summary
    : new FindingSentence(entry).render(record);
}
