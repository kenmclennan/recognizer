import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  PRINCIPLES,
  principleName,
  principleOf,
  ViolationPrinciple,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { REPO } from "./helpers.js";

const shared = JSON.parse(
  readFileSync(join(REPO, "fixtures/sensors/principles.json"), "utf8"),
);

describe("the principle registry", () => {
  it("pins each entry's id, name and citation", () => {
    expect(PRINCIPLES).toEqual([
      {
        id: "levelization",
        name: "Levelization",
        citation: {
          author: "John Lakos",
          work: "Large-Scale C++ Software Design",
          year: 1996,
        },
      },
      {
        id: "dependency-inversion-principle",
        name: "Dependency Inversion Principle",
        citation: {
          author: "Robert C. Martin",
          work: "The Dependency Inversion Principle, C++ Report",
          year: 1996,
        },
      },
      { id: "repository-policy", name: "Repository policy" },
      {
        id: "information-hiding",
        name: "Information hiding",
        citation: {
          author: "David Parnas",
          work: "On the Criteria To Be Used in Decomposing Systems into Modules",
          year: 1972,
        },
      },
      {
        id: "dead-code",
        name: "Dead code",
        citation: {
          author: "Robert C. Martin",
          work: "Clean Code",
          year: 2008,
          locator: "heuristic G9",
        },
      },
      {
        id: "small-functions",
        name: "Functions should be small",
        citation: {
          author: "Robert C. Martin",
          work: "Clean Code",
          year: 2008,
          locator: "chapter 3",
        },
      },
      {
        id: "dont-repeat-yourself",
        name: "Don't Repeat Yourself",
        citation: {
          author: "Andrew Hunt and David Thomas",
          work: "The Pragmatic Programmer",
          year: 1999,
        },
      },
      {
        id: "cyclomatic-complexity-limit",
        name: "Cyclomatic complexity limit",
        citation: {
          author: "Thomas J. McCabe",
          work: "A Complexity Measure, IEEE Transactions on Software Engineering",
          year: 1976,
          locator: "page 314, upper bound of 10",
        },
      },
    ]);
  });

  it("has exactly eight entries", () => {
    expect(PRINCIPLES).toHaveLength(8);
  });

  it("holds none of the entries fixtures/sensors/principles.json holds", () => {
    expect(shared).toHaveLength(3);

    for (const entry of shared) {
      expect(PRINCIPLES.map((one) => one.id)).not.toContain(entry.id);
    }
  });

  it("names a registered id and returns any other string unchanged", () => {
    expect(principleName("dead-code")).toBe("Dead code");
    expect(principleName("old-principle")).toBe("old-principle");
    expect(principleName("name-your-constants")).toBe("name-your-constants");
  });

  it("writes no citation key for the repository policy", () => {
    expect("citation" in principleOf("repository-policy")).toBe(false);
    expect(principleOf("levelization").citation?.year).toBe(1996);
  });
});

describe("the principle a rule violation cites", () => {
  const level = { type: "level", fromLevel: "a", toLevel: "b" } as const;
  const uses = {
    type: "uses",
    fromComponent: "a",
    toComponent: "b",
  } as const;
  const forbid = { type: "forbid", pattern: "* -> *" } as const;

  it("is the Dependency Inversion Principle when any rule is a level", () => {
    expect(new ViolationPrinciple([level]).name()).toBe(
      "dependency-inversion-principle",
    );
    expect(new ViolationPrinciple([uses, level]).name()).toBe(
      "dependency-inversion-principle",
    );
  });

  it("is the repository policy when every rule is uses or forbid", () => {
    expect(new ViolationPrinciple([uses]).name()).toBe("repository-policy");
    expect(new ViolationPrinciple([uses, forbid]).name()).toBe(
      "repository-policy",
    );
  });
});

describe("docs/principles.md table", () => {
  const table = readFileSync(join(REPO, "docs/principles.md"), "utf8");

  it("names every registered principle", () => {
    for (const entry of PRINCIPLES) {
      expect(table).toContain(entry.name);
    }
  });

  it.each([
    "`cycle`",
    "`level`",
    "`forbid`",
    "`unused_exports`",
    "`orphan`",
    "`private_imports`",
    "`long_function`",
    "`duplication`",
    "`crap`",
    "`mutation`",
    "`complexity`",
    "`coverage`",
  ])("has a row for %s", (kind) => {
    const rows = table
      .split("\n")
      .filter((line) => line.startsWith("|") && line.includes(kind));

    expect(rows.length).toBeGreaterThanOrEqual(1);
  });
});
