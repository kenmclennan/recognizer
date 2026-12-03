import {
  AgentDenyRules,
  type AgentFiles,
  type ProtectedPaths,
} from "../../src/index.js";

export class FakeAgentFiles implements AgentFiles {
  readonly files = new Map<string, string>();
  readonly directories = new Set<string>();
  settingsWrites = 0;
  skillWrites = 0;
  removals = 0;
  settingsReads = 0;

  constructor(private readonly home = "/home/someone") {}

  settingsPath(): string {
    return `${this.home}/.claude/settings.json`;
  }

  skillPath(folder: string): string {
    return `${this.home}/.claude/skills/${folder}/SKILL.md`;
  }

  denyRules(paths: ProtectedPaths): AgentDenyRules {
    return new AgentDenyRules(
      paths.closed().flatMap((glob) => [`Read(${glob})`, `Edit(${glob})`]),
      paths.reopened().flatMap((glob) => [`Read(!${glob})`, `Edit(!${glob})`]),
    );
  }

  placeSettings(text: string): void {
    this.files.set(this.settingsPath(), text);
  }

  placeSkill(folder: string, text: string): void {
    this.files.set(this.skillPath(folder), text);
    this.directories.add(this.folderOf(folder));
  }

  placeOther(folder: string): void {
    this.files.set(`${this.folderOf(folder)}/other.txt`, "other");
    this.directories.add(this.folderOf(folder));
  }

  settingsText(): string | null {
    return this.files.get(this.settingsPath()) ?? null;
  }

  skillText(folder: string): string | null {
    return this.files.get(this.skillPath(folder)) ?? null;
  }

  folderExists(folder: string): boolean {
    return this.directories.has(this.folderOf(folder));
  }

  leftovers(): string[] {
    return [...this.files.keys()].filter((path) => path.endsWith(".tmp"));
  }

  readSettings(): string | null {
    this.settingsReads += 1;

    return this.settingsText();
  }

  writeSettings(text: string): void {
    this.settingsWrites += 1;
    this.files.set(this.settingsPath(), text);
  }

  readSkill(folder: string): string | null {
    return this.skillText(folder);
  }

  writeSkill(folder: string, text: string): void {
    this.skillWrites += 1;
    this.placeSkill(folder, text);
  }

  removeSkill(folder: string): void {
    this.removals += 1;
    this.files.delete(this.skillPath(folder));

    const prefix = `${this.folderOf(folder)}/`;
    const occupied = [...this.files.keys()].some((path) =>
      path.startsWith(prefix),
    );

    if (!occupied) {
      this.directories.delete(this.folderOf(folder));
    }
  }

  private folderOf(folder: string): string {
    return `${this.home}/.claude/skills/${folder}`;
  }
}
