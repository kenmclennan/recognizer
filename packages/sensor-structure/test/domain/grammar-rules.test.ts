import { describe, expect, it } from "vitest";
import { GrammarCatalogue } from "../../src/domain/measurement/duplication/grammar-catalogue.value-object.js";
import type { GrammarRule } from "../../src/domain/measurement/duplication/grammar-rule.port.js";
import { SourceFileName } from "../../src/domain/measurement/duplication/source-file-name.value-object.js";

function rule(name: string, extensions: string[]): GrammarRule {
  return {
    name,
    extensions,
    function_types: [],
    scope_types: [],
    branch_types: [],
    boolean_operators: [],
    bound_function_types: [],
    function_names: [],
    span: null,
    vocabulary: null,
  };
}

describe("GrammarCatalogue.ruleFor", () => {
  const rules = [rule("toy", [".toy", ".tz"]), rule("other", [".tz", ".oth"])];

  it("returns the rule whose extension matches, lower-cased", () => {
    expect(
      new GrammarCatalogue(rules).ruleFor(new SourceFileName("a/b.TOY"))?.name,
    ).toBe("toy");
    expect(
      new GrammarCatalogue(rules).ruleFor(new SourceFileName("c.oth"))?.name,
    ).toBe("other");
  });

  it("returns null for an unknown extension or none", () => {
    expect(
      new GrammarCatalogue(rules).ruleFor(new SourceFileName("a.unknown")),
    ).toBeNull();
    expect(
      new GrammarCatalogue(rules).ruleFor(new SourceFileName("Makefile")),
    ).toBeNull();
    expect(
      new GrammarCatalogue([]).ruleFor(new SourceFileName("a.toy")),
    ).toBeNull();
  });

  it("returns the first rule when two claim an extension", () => {
    expect(
      new GrammarCatalogue(rules).ruleFor(new SourceFileName("a.tz"))?.name,
    ).toBe("toy");
  });
});
