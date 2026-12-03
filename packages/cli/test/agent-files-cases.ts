import { type AgentFiles, InvalidRequest } from "@recognizer/core";
import { describe, expect, it } from "vitest";

export interface AgentFilesSubject {
  files: Omit<AgentFiles, "denyRules">;
  recognizerDenyRules(): string[];
  placeSettings(text: string): void;
  placeSkill(folder: string, text: string): void;
  placeOther(folder: string): void;
  settingsText(): string | null;
  skillText(folder: string): string | null;
  folderExists(folder: string): boolean;
  leftovers(): string[];
}

export function agentFilesCases(
  title: string,
  make: () => AgentFilesSubject,
): void {
  describe(title, () => {
    it("deny_rules_close_each_protected_glob_to_read_and_edit_then_reopen_its_exceptions", () => {
      expect(make().recognizerDenyRules()).toEqual([
        "Read(**/.recognizer/**)",
        "Edit(**/.recognizer/**)",
        "Read(!**/.recognizer/config.yaml)",
        "Edit(!**/.recognizer/config.yaml)",
      ]);
    });

    it("absent_files_read_as_null", () => {
      const { files } = make();

      expect(files.readSettings()).toBeNull();
      expect(files.readSkill("one")).toBeNull();
    });

    it("write_settings_creates_the_folder_and_leaves_no_temporary_file", () => {
      const subject = make();

      subject.files.writeSettings("{}\n");

      expect(subject.settingsText()).toBe("{}\n");
      expect(subject.files.readSettings()).toBe("{}\n");
      expect(subject.leftovers()).toEqual([]);
    });

    it("write_settings_replaces_the_whole_text", () => {
      const subject = make();

      subject.placeSettings("a long first text that is replaced\n");
      subject.files.writeSettings("short\n");

      expect(subject.settingsText()).toBe("short\n");
    });

    it("write_skill_creates_its_folder", () => {
      const subject = make();

      expect(subject.folderExists("one")).toBe(false);

      subject.files.writeSkill("one", "text\n");

      expect(subject.folderExists("one")).toBe(true);
      expect(subject.files.readSkill("one")).toBe("text\n");
    });

    it("remove_skill_removes_an_emptied_folder", () => {
      const subject = make();

      subject.placeSkill("one", "text\n");
      subject.files.removeSkill("one");

      expect(subject.skillText("one")).toBeNull();
      expect(subject.folderExists("one")).toBe(false);
    });

    it("remove_skill_keeps_a_folder_holding_another_file", () => {
      const subject = make();

      subject.placeSkill("one", "text\n");
      subject.placeOther("one");
      subject.files.removeSkill("one");

      expect(subject.skillText("one")).toBeNull();
      expect(subject.folderExists("one")).toBe(true);
    });

    it("paths_name_the_claude_folder_under_one_home", () => {
      const { files } = make();

      expect(files.settingsPath().endsWith("/.claude/settings.json")).toBe(
        true,
      );
      expect(
        files.skillPath("one").endsWith("/.claude/skills/one/SKILL.md"),
      ).toBe(true);
    });
  });
}

export function refusesWithoutHome(build: () => unknown): void {
  try {
    build();
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidRequest);
    expect((error as InvalidRequest).messages).toEqual(["HOME is not set"]);

    return;
  }

  expect.unreachable("expected a refusal");
}
