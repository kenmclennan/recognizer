import { join } from "node:path";
import {
  AgentDenyRules,
  type AgentFiles,
  InvalidRequest,
  type ProtectedPaths,
} from "@recognizer/core";
import type { Io } from "../../cli.js";

export class AgentFilesAdapter implements AgentFiles {
  private readonly folder: string;

  constructor(private readonly io: Io) {
    const home = io.env("HOME");

    if (home === undefined || home === "") {
      throw new InvalidRequest(["HOME is not set"]);
    }

    this.folder = join(home, ".claude");
  }

  settingsPath(): string {
    return join(this.folder, "settings.json");
  }

  skillPath(folder: string): string {
    return join(this.folder, "skills", folder, "SKILL.md");
  }

  denyRules(paths: ProtectedPaths): AgentDenyRules {
    return new AgentDenyRules(
      paths.closed().flatMap((glob) => [`Read(${glob})`, `Edit(${glob})`]),
      paths.reopened().flatMap((glob) => [`Read(!${glob})`, `Edit(!${glob})`]),
    );
  }

  readSettings(): string | null {
    return this.read(this.settingsPath());
  }

  writeSettings(text: string): void {
    const path = this.settingsPath();
    const temporary = `${path}.tmp`;

    this.io.writeFile(temporary, text);
    this.io.rename(temporary, path);
  }

  readSkill(folder: string): string | null {
    return this.read(this.skillPath(folder));
  }

  writeSkill(folder: string, text: string): void {
    this.io.writeFile(this.skillPath(folder), text);
  }

  removeSkill(folder: string): void {
    const path = this.skillPath(folder);
    const directory = join(path, "..");

    this.io.remove(path);

    if (this.io.exists(directory) && this.io.readDir(directory).length === 0) {
      this.io.removeDir(directory);
    }
  }

  private read(path: string): string | null {
    return this.io.exists(path) ? this.io.readFile(path) : null;
  }
}
