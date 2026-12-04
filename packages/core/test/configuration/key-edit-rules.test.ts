import { describe, expect, it } from "vitest";
import {
  CORE_KEYS,
  ConfigKey,
  EditedKey,
  ExistingNode,
  ForbidRuleValue,
  KeyEditRules,
  KeySchemas,
} from "../../src/index.js";
import { STRUCTURE_KEYS } from "./structure-manifest.js";

const published = KeySchemas.of([CORE_KEYS, STRUCTURE_KEYS]).publish("config");
const RETIRED = "install";
const rules = KeyEditRules.over(published);

describe("key paths", () => {
  it("refuses a key path with an empty segment", () => {
    expect(ConfigKey.parse("a..b", "key")).toEqual({
      reason: "a key is dotted names with none empty",
    });
  });

  it("refuses the empty string as a key path", () => {
    expect(ConfigKey.parse("", "key")).toEqual({
      reason: "a key is dotted names with none empty",
    });
  });

  it("refuses a section path with an empty segment", () => {
    expect(ConfigKey.parse("a..b", "section")).toEqual({
      reason: "a section is dotted names with none empty",
    });
  });

  it("accepts a path with no empty segment", () => {
    const parsed = ConfigKey.parse("a", "key");

    expect("key" in parsed ? parsed.key.segments() : parsed).toEqual(["a"]);
  });

  it("splits without refusing an empty segment", () => {
    expect(ConfigKey.segmentsOf("a..b")).toEqual(["a", "", "b"]);
  });
});

describe("resolving a key or section", () => {
  it("finds a published key", () => {
    expect(
      "found" in rules.resolveKey(["sensors", "structure", "enabled"]),
    ).toBe(false);
  });

  it("flags a path that names a section as a section, not a key", () => {
    const resolved = rules.resolveKey(["sensors", "mine"]);

    expect(resolved).toEqual({
      reason: "sensors.mine is a section, not a key",
      isSection: true,
    });
  });

  it("does not flag an unknown path as a section", () => {
    const resolved = rules.resolveKey(["nonsense"]);

    expect("isSection" in resolved && resolved.isSection).toBe(false);
  });

  it("refuses a key given where a section is wanted", () => {
    const typed = ["sensors", "structure", "duplication", "threshold"];
    const resolved = rules.resolveSection(typed.join("."), typed);

    expect(resolved).toEqual({
      reason: `${typed.join(".")} is a key, not a section; remove it with --unset`,
    });
  });

  it("states the key-is-section text", () => {
    expect(EditedKey.of("a.b").sectionRefusal()).toBe(
      "a.b is a section, not a key",
    );
  });
});

describe("retired keys", () => {
  it("refuses a write to a retired key that resolves", () => {
    expect(EditedKey.of(RETIRED).retiredWriteRefusal(true)).toContain(
      "is retired",
    );
  });

  it("refuses a write beneath a retired path", () => {
    expect(EditedKey.of(`${RETIRED}.x`).retiredWriteRefusal(false)).toContain(
      "is retired",
    );
  });

  it("does not refuse the exact retired path when it does not resolve", () => {
    expect(EditedKey.of(RETIRED).retiredWriteRefusal(true)).not.toBeNull();
    expect(EditedKey.of(RETIRED).retiredWriteRefusal(false)).toBeNull();
  });

  it("does not refuse a key that is not retired", () => {
    expect(EditedKey.of("nonsense").retiredWriteRefusal(true)).toBeNull();
  });

  it("unsets the exact retired path with no value", () => {
    expect(EditedKey.of(RETIRED).retiredUnsetDecision(undefined)).toEqual({
      kind: "unset-retired",
      path: ["install"],
    });
  });

  it("refuses the exact retired path with a value", () => {
    const decision = EditedKey.of(RETIRED).retiredUnsetDecision("3");

    expect(decision.kind).toBe("refused");
  });

  it("refuses a path beneath a retired path", () => {
    expect(
      EditedKey.of(`${RETIRED}.x`).retiredUnsetDecision(undefined).kind,
    ).toBe("refused");
  });

  it("decides nothing for a key that is not retired", () => {
    expect(EditedKey.of("nonsense").retiredUnsetDecision(undefined)).toEqual({
      kind: "none",
    });
  });
});

describe("value counts", () => {
  it("refuses a set on a multi key", () => {
    expect(EditedKey.of("k").valueCountRefusal("set", true)).toBe(
      "k holds a list; add an item with --add",
    );
    expect(EditedKey.of("k").valueCountRefusal("set", false)).toBeNull();
  });

  it("refuses an add on a single key", () => {
    expect(EditedKey.of("k").valueCountRefusal("add", false)).toBe(
      "k holds one value; set it without --add",
    );
    expect(EditedKey.of("k").valueCountRefusal("add", true)).toBeNull();
  });

  it("refuses an unset with a value on a single key", () => {
    expect(EditedKey.of("k").valueCountRefusal("unset", false)).toBe(
      "k holds one value; unset it without a value",
    );
    expect(EditedKey.of("k").valueCountRefusal("unset", true)).toBeNull();
  });
});

describe("what already occupies a key", () => {
  it("names --remove-section when a section is there", () => {
    expect(ExistingNode.of("section").occupantRefusal("k", false)).toBe(
      "k is a section; remove it with --remove-section first",
    );
  });

  it("names --unset when a list is there", () => {
    expect(ExistingNode.of("list").occupantRefusal("k", false)).toBe(
      "k is a list; remove it with --unset first",
    );
  });

  it("allows an empty or scalar occupant and a switch to a map", () => {
    expect(ExistingNode.of("empty").occupantRefusal("k", false)).toBeNull();
    expect(ExistingNode.of("scalar").occupantRefusal("k", false)).toBeNull();
    expect(ExistingNode.of("section").occupantRefusal("k", true)).toBeNull();
  });

  it("switches to a map only for a section at a boolean key that holds published keys below it", () => {
    const typed = ["sensors", "structure", "warnings", "complexity"];
    const steps = rules.stepsFor(typed);

    expect(ExistingNode.of("section").switchesToMap("boolean", steps)).toBe(
      true,
    );
    expect(ExistingNode.of("scalar").switchesToMap("boolean", steps)).toBe(
      false,
    );
    expect(ExistingNode.of("section").switchesToMap("string", steps)).toBe(
      false,
    );
    expect(
      ExistingNode.of("section").switchesToMap(
        "boolean",
        rules.stepsFor(["a", "b"]),
      ),
    ).toBe(false);
    expect(
      ExistingNode.of("section").switchesToMap(
        "boolean",
        rules.stepsFor(["sensors", "structure", "warnings", "cycle"]),
      ),
    ).toBe(false);
  });

  it("states the not-a-list text", () => {
    expect(ExistingNode.of("scalar").notAListRefusal("k")).toBe(
      "k is a scalar, not a list",
    );
  });

  it("states the not-a-section text", () => {
    expect(ExistingNode.of("list").notASectionRefusal("s")).toBe(
      "s is a list, not a section",
    );
  });
});

describe("descent and unreachable texts", () => {
  it("names the subject when the parent path is empty", () => {
    expect(
      ExistingNode.of("scalar").descentRefusal({
        parent: "",
        subject: "config",
        wantsList: false,
      }),
    ).toBe("the config is a scalar, not a section");
  });

  it("names the dotted parent when it is not empty", () => {
    expect(
      ExistingNode.of("section").descentRefusal({
        parent: "a.b",
        subject: "policy",
        wantsList: true,
      }),
    ).toBe("a.b is a section, not a list of entries");
  });

  it("states each unreachable text", () => {
    expect(EditedKey.of("k").unreachableRefusal("set")).toBe(
      "k cannot be set here",
    );
    expect(EditedKey.of("k").unreachableRefusal("add")).toBe(
      "k cannot be added to here",
    );
    expect(EditedKey.of("k").unreachableRefusal("add-section")).toBe(
      "k cannot be added here",
    );
  });

  it("states the unset-of-section text", () => {
    expect(EditedKey.of("k").sectionUnsetRefusal()).toBe(
      "k is a section; remove it with --remove-section",
    );
  });
});

describe("policy forbid rules and emptied holders", () => {
  it("removes a forbid rule written with or without the prefix on a policy list", () => {
    expect(
      ForbidRuleValue.of("forbid={}").isRemovalFrom("policy", "forbid", "list"),
    ).toBe(true);
    expect(
      ForbidRuleValue.of("{}").isRemovalFrom("policy", "forbid", "list"),
    ).toBe(true);
  });

  it("does not treat the same raw as a forbid rule on a config subject", () => {
    expect(
      ForbidRuleValue.of("{}").isRemovalFrom("config", "forbid", "list"),
    ).toBe(false);
    expect(
      ForbidRuleValue.of("x").isRemovalFrom("policy", "forbid", "list"),
    ).toBe(false);
    expect(
      ForbidRuleValue.of("{}").isRemovalFrom("policy", "forbid", "scalar"),
    ).toBe(false);
  });

  it("strips the forbid prefix", () => {
    expect(ForbidRuleValue.of("forbid={}").rule()).toBe("{}");
    expect(ForbidRuleValue.of("{}").rule()).toBe("{}");
  });

  it("drops an emptied holder at an on/off key that holds settings", () => {
    const steps = rules.stepsFor([
      "sensors",
      "structure",
      "warnings",
      "long_function",
      "limit",
    ]);

    expect(steps.dropsEmptyHolder()).toBe(true);
  });

  it("drops an emptied holder for a describer root", () => {
    expect(rules.stepsFor(["describer", "model"]).dropsEmptyHolder()).toBe(
      true,
    );
  });

  it("keeps an emptied holder elsewhere", () => {
    expect(rules.stepsFor(["a", "b"]).dropsEmptyHolder()).toBe(false);
  });
});
