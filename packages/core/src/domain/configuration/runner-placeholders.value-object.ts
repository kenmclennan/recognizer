import { FolderSlug } from "./folder-slug.value-object.js";
import { PlaceholderText } from "./placeholder-text.value-object.js";

export class RunnerPlaceholders {
  private constructor(private readonly values: Record<string, string>) {}

  static of(directory: string, name: string): RunnerPlaceholders {
    const depth = directory === "." ? 0 : directory.split("/").length;

    return new RunnerPlaceholders({
      up: "../".repeat(depth),
      slug: FolderSlug.of(name).text(),
    });
  }

  fill(text: string): string {
    return PlaceholderText.of(text).filled(this.values) as string;
  }
}
