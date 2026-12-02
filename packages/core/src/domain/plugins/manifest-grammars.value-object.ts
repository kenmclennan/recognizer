import type { Manifest } from "./plugin-manifest.value-object.js";

export class ManifestGrammars {
  constructor(private readonly manifest: Manifest) {}

  withoutVocabulary(): string[] {
    return this.grammars()
      .filter(
        (entry) => entry.vocabulary === undefined || entry.vocabulary === null,
      )
      .map((entry) => String(entry.name));
  }

  withoutFields(): string[] {
    return this.grammars()
      .filter((entry) => {
        if (entry.vocabulary === undefined || entry.vocabulary === null) {
          return false;
        }

        const fields = (entry.vocabulary as { fields?: unknown }).fields;

        return (
          typeof fields !== "object" || fields === null || Array.isArray(fields)
        );
      })
      .map((entry) => String(entry.name));
  }

  vocabularyMessage(program: string): string {
    return `${program} publishes no vocabulary for the ${this.withoutVocabulary().join(", ")} grammar, so structural analysis reads comments and literals into fingerprints and treats no function shape as trivial`;
  }

  fieldsMessage(program: string): string {
    return `${program} publishes no fields declaration for the ${this.withoutFields().join(", ")} grammar, so it is unknown whether structural analysis can name a function or count operator-based complexity`;
  }

  private grammars(): {
    readonly name?: unknown;
    readonly vocabulary?: unknown;
  }[] {
    return (this.manifest.languages ?? []).flatMap((language) => {
      const grammars = (language as { grammars?: unknown }).grammars;

      return Array.isArray(grammars)
        ? (grammars as { name?: unknown; vocabulary?: unknown }[])
        : [];
    });
  }
}
