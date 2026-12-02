import { describe, expect, it } from "vitest";
import { AgentDenyRules } from "../../src/index.js";

const READ = "Read(**/.recognizer/**)";
const EDIT = "Edit(**/.recognizer/**)";
const READ_EXCEPT = "Read(!**/.recognizer/config.yaml)";
const EDIT_EXCEPT = "Edit(!**/.recognizer/config.yaml)";

describe("arrangedDenyRules", () => {
  it("an_empty_list_gets_the_four_rules_in_order", () => {
    const { deny, changes } = AgentDenyRules.recognizer().arranged([]);

    expect(deny).toEqual([READ, EDIT, READ_EXCEPT, EDIT_EXCEPT]);
    expect(changes).toEqual([
      `added deny rule ${READ}`,
      `added deny rule ${EDIT}`,
      `added deny rule ${READ_EXCEPT}`,
      `added deny rule ${EDIT_EXCEPT}`,
    ]);
  });

  it("a_carve_out_right_after_the_last_base_rule_is_left_alone", () => {
    const { deny, changes } = AgentDenyRules.recognizer().arranged([
      READ,
      EDIT,
      READ_EXCEPT,
    ]);

    expect(deny).toEqual([READ, EDIT, READ_EXCEPT, EDIT_EXCEPT]);
    expect(changes).toEqual([`added deny rule ${EDIT_EXCEPT}`]);
  });

  it("carve_outs_listed_before_the_rules_they_narrow_are_moved_after_them", () => {
    const { deny, changes } = AgentDenyRules.recognizer().arranged([
      READ_EXCEPT,
      READ,
      EDIT_EXCEPT,
      EDIT,
    ]);

    expect(deny).toEqual([READ, EDIT, READ_EXCEPT, EDIT_EXCEPT]);
    expect(changes).toEqual([
      `moved deny rule ${READ_EXCEPT}`,
      `moved deny rule ${EDIT_EXCEPT}`,
    ]);
  });

  it("a_mixed_list_reports_one_moved_and_one_added", () => {
    const { deny, changes } = AgentDenyRules.recognizer().arranged([
      READ,
      READ_EXCEPT,
      EDIT,
    ]);

    expect(deny).toEqual([READ, EDIT, READ_EXCEPT, EDIT_EXCEPT]);
    expect(changes).toEqual([
      `moved deny rule ${READ_EXCEPT}`,
      `added deny rule ${EDIT_EXCEPT}`,
    ]);
  });

  it("a_complete_list_with_foreign_rules_has_no_changes", () => {
    const present = ["Read(.env)", READ, EDIT, READ_EXCEPT, EDIT_EXCEPT];

    expect(present.length).toBeGreaterThan(0);

    const { deny, changes } = AgentDenyRules.recognizer().arranged(present);

    expect(deny).toEqual(present);
    expect(changes).toEqual([]);
  });
});
