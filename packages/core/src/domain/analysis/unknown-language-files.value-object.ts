import type { Repository } from "../repository.js";
import type { UnknownFiles } from "../sensing/sensor-findings.value-object.js";
import type { LanguageBehaviour } from "./language-behaviour.value-object.js";

export class UnknownLanguageFiles {
  private constructor(
    private readonly repository: Repository,
    private readonly unknown: UnknownFiles | null,
  ) {}

  static in(
    repository: Repository,
    behaviour: LanguageBehaviour,
  ): UnknownLanguageFiles {
    const unknown = repository.files.filter(
      (file) => !behaviour.publishes(file.language),
    );

    return new UnknownLanguageFiles(
      repository,
      unknown.length === 0
        ? null
        : {
            languages: UnknownLanguageFiles.sorted(
              unknown.map((file) => file.language),
            ),
            files: UnknownLanguageFiles.sorted(
              unknown.map((file) => file.path),
            ),
          },
    );
  }

  files(): UnknownFiles | null {
    return this.unknown;
  }

  narrowedTo(named: ReadonlySet<string>): UnknownFiles | null {
    if (this.unknown === null) {
      return null;
    }

    const kept = new Set(this.unknown.files.filter((path) => named.has(path)));

    if (kept.size === 0) {
      return null;
    }

    return {
      languages: UnknownLanguageFiles.sorted(
        this.repository.files
          .filter((file) => kept.has(file.path))
          .map((file) => file.language),
      ),
      files: UnknownLanguageFiles.sorted(kept),
    };
  }

  private static sorted(values: Iterable<string>): string[] {
    return [...new Set(values)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }
}
