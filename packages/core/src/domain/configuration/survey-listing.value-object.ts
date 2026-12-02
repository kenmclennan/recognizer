import { SKIPPED_DIRECTORIES } from "../language-rule.js";
import { OrderedText } from "./ordered-text.value-object.js";

export class SurveyListing {
  private constructor(private readonly listing: readonly string[]) {}

  static of(listing: readonly string[]): SurveyListing {
    return new SurveyListing(listing);
  }

  files(): string[] {
    return this.listing
      .filter(
        (path) =>
          !path
            .split("/")
            .slice(0, -1)
            .some((part) => SKIPPED_DIRECTORIES.has(part)),
      )
      .sort((a, b) => OrderedText.of(a).compareTo(b));
  }
}
