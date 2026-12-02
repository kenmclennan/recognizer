import type { Repository } from "../repository.js";
import { OrderedText } from "./ordered-text.value-object.js";
import type {
  SurveyFolder,
  SurveyLanguage,
} from "./setup-survey.value-object.js";
import { TopFolder } from "./top-folder.value-object.js";

const FOLDER_LIMIT = 5;

export class ScannedLanguages {
  private constructor(private readonly repository: Repository) {}

  static of(repository: Repository): ScannedLanguages {
    return new ScannedLanguages(repository);
  }

  languages(): SurveyLanguage[] {
    return this.repository.extractions
      .map((extraction) => {
        const paths = this.repository.files
          .filter((file) => file.language === extraction.language)
          .map((file) => file.path);

        return {
          language: extraction.language,
          files: paths.length,
          folders: this.foldersOf(paths),
          mark: null,
        };
      })
      .sort((a, b) => OrderedText.of(a.language).compareTo(b.language));
  }

  private foldersOf(paths: string[]): SurveyFolder[] {
    const counts = new Map<string, number>();

    for (const path of paths) {
      const folder = TopFolder.of(path).name();

      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    }

    return [...counts]
      .map(([path, files]) => ({ path, files }))
      .sort(
        (a, b) => b.files - a.files || OrderedText.of(a.path).compareTo(b.path),
      )
      .slice(0, FOLDER_LIMIT);
  }
}
