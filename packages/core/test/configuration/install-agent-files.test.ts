import { describe, expect, it } from "vitest";
import {
  type AgentSkill,
  InstallAgentFilesUseCase,
  InvalidRequest,
  UninstallAgentFilesUseCase,
} from "../../src/index.js";
import { FakeAgentFiles } from "../fakes/fake-agent-files.js";

const SKILLS: AgentSkill[] = [
  { folder: "one", text: "first\n" },
  { folder: "two", text: "second\n" },
];

const RULES = [
  "Read(**/.recognizer/**)",
  "Edit(**/.recognizer/**)",
  "Read(!**/.recognizer/config.yaml)",
  "Edit(!**/.recognizer/config.yaml)",
];

function messagesOf(run: () => unknown): string[] {
  try {
    run();
  } catch (error) {
    if (error instanceof InvalidRequest) {
      return error.messages;
    }

    throw error;
  }

  return [];
}

describe("installAgentFiles", () => {
  it("install_writes_settings_before_skills_and_reports_skills_first", () => {
    const files = new FakeAgentFiles();
    const lines = new InstallAgentFilesUseCase(files, JSON).execute(SKILLS);

    expect(lines).toEqual([
      `wrote ${files.skillPath("one")}`,
      `wrote ${files.skillPath("two")}`,
      ...RULES.map((rule) => `added deny rule ${rule}`),
    ]);
    expect(JSON.parse(files.settingsText() as string)).toEqual({
      permissions: { deny: RULES },
    });
    expect(files.settingsText()?.endsWith("}\n")).toBe(true);
  });

  it("install_is_a_no_op_the_second_time", () => {
    const files = new FakeAgentFiles();

    new InstallAgentFilesUseCase(files, JSON).execute(SKILLS);

    expect([files.settingsWrites, files.skillWrites]).toEqual([1, 2]);
    expect(new InstallAgentFilesUseCase(files, JSON).execute(SKILLS)).toEqual(
      [],
    );
    expect([files.settingsWrites, files.skillWrites]).toEqual([1, 2]);
  });

  it("install_reports_a_missing_skill_as_wrote_and_a_differing_one_as_updated", () => {
    const files = new FakeAgentFiles();
    const three = [...SKILLS, { folder: "three", text: "third\n" }];

    files.placeSkill("one", "first\n");
    files.placeSkill("three", "old\n");

    const lines = new InstallAgentFilesUseCase(files, JSON).execute(three);

    expect(lines.slice(0, 2)).toEqual([
      `wrote ${files.skillPath("two")}`,
      `updated ${files.skillPath("three")}`,
    ]);
    expect(files.skillWrites).toBe(2);
    expect(files.skillText("three")).toBe("third\n");
  });

  const unsafe: [string, string, string][] = [
    ["not json", "{nope", "is not valid JSON; nothing was written"],
    ["an array", "[]", "is not a JSON object; nothing was written"],
    [
      "permissions a string",
      '{"permissions":"x"}',
      "permissions in PATH is not an object; nothing was written",
    ],
    [
      "deny an object",
      '{"permissions":{"deny":{}}}',
      "permissions.deny in PATH is not an array; nothing was written",
    ],
  ];

  for (const [name, text, message] of unsafe) {
    for (const verb of [
      {
        name: "installAgentFiles",
        run: (files: FakeAgentFiles, skills: AgentSkill[]) =>
          new InstallAgentFilesUseCase(files, JSON).execute(skills),
      },
      {
        name: "uninstallAgentFiles",
        run: (files: FakeAgentFiles, skills: AgentSkill[]) =>
          new UninstallAgentFilesUseCase(files, JSON).execute(skills),
      },
    ]) {
      it(`an_unsafe_settings_text_throws_invalid_request_and_writes_nothing (${name}, ${verb.name})`, () => {
        const files = new FakeAgentFiles();

        files.placeSettings(text);
        files.placeSkill("one", "first\n");

        const messages = messagesOf(() => verb.run(files, SKILLS));
        const path = files.settingsPath();
        const expected = message.includes("PATH")
          ? message.replace("PATH", path)
          : `${path} ${message}`;

        expect(files.settingsReads).toBe(1);
        expect(messages).toEqual([expected]);
        expect(files.settingsWrites).toBe(0);
        expect(files.skillWrites).toBe(0);
        expect(files.removals).toBe(0);
      });
    }
  }
});

describe("uninstallAgentFiles", () => {
  it("uninstall_removes_only_our_rules_and_drops_empty_permissions", () => {
    const files = new FakeAgentFiles();

    files.placeSettings(
      JSON.stringify({ theme: "dark", permissions: { deny: RULES } }),
    );

    const lines = new UninstallAgentFilesUseCase(files, JSON).execute(SKILLS);

    expect(lines).toEqual(RULES.map((rule) => `removed deny rule ${rule}`));
    expect(JSON.parse(files.settingsText() as string)).toEqual({
      theme: "dark",
    });

    files.placeSettings(
      JSON.stringify({ permissions: { deny: ["Read(.env)", ...RULES] } }),
    );
    new UninstallAgentFilesUseCase(files, JSON).execute(SKILLS);

    expect(JSON.parse(files.settingsText() as string)).toEqual({
      permissions: { deny: ["Read(.env)"] },
    });
  });

  it("uninstall_removes_the_skill_and_leaves_a_folder_holding_another_file", () => {
    const files = new FakeAgentFiles();

    files.placeSkill("one", "first\n");
    files.placeSkill("two", "second\n");
    files.placeOther("two");

    const lines = new UninstallAgentFilesUseCase(files, JSON).execute(SKILLS);

    expect(lines).toEqual([
      `removed ${files.skillPath("one")}`,
      `removed ${files.skillPath("two")}`,
    ]);
    expect(files.folderExists("one")).toBe(false);
    expect(files.folderExists("two")).toBe(true);
  });

  it("uninstall_reports_no_change_when_nothing_is_installed", () => {
    const files = new FakeAgentFiles();

    expect(new UninstallAgentFilesUseCase(files, JSON).execute(SKILLS)).toEqual(
      [],
    );
    expect(files.settingsWrites).toBe(0);
    expect(files.removals).toBe(0);
  });
});
