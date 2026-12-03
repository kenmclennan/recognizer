import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  InvalidRequest,
  RepositoryRoot,
  ShowViewUseCase,
  ViewName,
} from "../../src/index.js";
import { VisualisationWorld } from "./world.js";

const root = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

const table: { name: string; ok: boolean }[] = JSON.parse(
  readFileSync(join(root, "fixtures/view-names/syntax.json"), "utf8"),
);

describe("ViewName", () => {
  it("agrees with every row of the shared table", () => {
    expect(table).toHaveLength(19);

    for (const row of table) {
      expect(ViewName.isValid(row.name), JSON.stringify(row.name)).toBe(row.ok);
      expect(ViewName.parse(row.name) !== null, JSON.stringify(row.name)).toBe(
        row.ok,
      );
    }
  });

  it("holds the text it parsed", () => {
    expect(ViewName.parse("overview")?.value).toBe("overview");
    expect(String(ViewName.parse("overview"))).toBe("overview");
  });

  it("puts the bound between the 64th and 65th character", () => {
    expect(ViewName.MAX_LENGTH).toBe(64);
    expect(ViewName.isValid("a".repeat(64))).toBe(true);
    expect(ViewName.isValid("a".repeat(65))).toBe(false);
  });

  it("refuses a bad name through a use case with the same message", () => {
    const world = new VisualisationWorld();

    expect(() =>
      new ShowViewUseCase(world.ports).execute({
        root: RepositoryRoot.of("/r"),
        name: "-bad",
      }),
    ).toThrow(
      new InvalidRequest([
        "invalid view name: -bad (letters, digits, - and _, starting with a letter or digit, at most 64)",
      ]),
    );
  });

  it("accepts every committed saved view name", () => {
    const files = readdirSync(join(root, "fixtures", "views")).filter((file) =>
      file.endsWith(".json"),
    );

    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      expect(ViewName.isValid(file.slice(0, -".json".length)), file).toBe(true);
    }
  });
});

describe("ViewName.fromTitle", () => {
  it("slugs the worked examples", () => {
    expect(
      ViewName.fromTitle(
        "feat(app): one commits filter hides rows with nothing to show on every tab",
      ),
    ).toBe("feat-app-one-commits-filter-hides-rows-with-nothing-to-show-on");
    expect(
      ViewName.fromTitle(
        "#1026 feat(app): show a function's body length on the inspector card",
      ),
    ).toBe("1026-feat-app-show-a-function-s-body-length-on-the-inspector");
    expect(ViewName.fromTitle("4 commits, f8b2b6e to 3b3380c")).toBe(
      "4-commits-f8b2b6e-to-3b3380c",
    );
  });

  it("keeps 64 exactly when the next character is a dash", () => {
    expect(ViewName.fromTitle(`${"a".repeat(64)} b`)).toBe("a".repeat(64));
  });

  it("cuts back to the last dash when the next character is not one", () => {
    expect(ViewName.fromTitle(`${"a".repeat(63)} b`)).toBe("a".repeat(63));
    expect(ViewName.fromTitle("a".repeat(70))).toBe("a".repeat(64));
  });

  it("gives an empty name for only symbols", () => {
    expect(ViewName.fromTitle("!!!")).toBe("");
  });

  it("always passes ViewName or is empty", () => {
    for (const title of [
      "x ".repeat(80),
      "Ünïcode título longer than sixty four characters, surely, yes it is",
      "-- leading",
    ]) {
      const name = ViewName.fromTitle(title);

      expect(name === "" || ViewName.isValid(name)).toBe(true);
    }
  });
});
