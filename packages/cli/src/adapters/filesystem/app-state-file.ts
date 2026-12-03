import { join } from "node:path";
import { InvalidRequest } from "@recognizer/core";
import { appConfigDir } from "../../app-settings.js";
import type { Io } from "../../cli.js";
import { saveRepositoryText } from "./save-repository-text.js";

export class AppStateFile {
  constructor(
    private readonly io: Io,
    private readonly name: string,
  ) {}

  load(): unknown {
    const file = this.path();

    if (!this.io.exists(file)) {
      return null;
    }

    const text = this.io.readFile(file);

    try {
      return JSON.parse(text);
    } catch {
      throw new InvalidRequest([`${file} is not valid JSON; fix or remove it`]);
    }
  }

  loadAs<Held>(parsed: (json: unknown) => Held | null, absent: Held): Held {
    const json = this.load();

    if (json === null) {
      return absent;
    }

    const held = parsed(json);

    if (held === null) {
      throw new InvalidRequest([
        `${this.path()} holds an entry in the wrong form; fix or remove it`,
      ]);
    }

    return held;
  }

  store(value: unknown): void {
    saveRepositoryText(
      this.io,
      this.path(),
      `${JSON.stringify(value, null, 2)}\n`,
    );
  }

  private path(): string {
    return join(appConfigDir(this.io), this.name);
  }
}
