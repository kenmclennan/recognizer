import type { LanguageRule, TestFileRule } from "../language-rule.js";

class TestFileMatcher {
  private readonly extensions: readonly string[];
  private readonly directoryNames: ReadonlySet<string>;
  private readonly directorySuffixes: readonly string[];
  private readonly basenamePatterns: readonly RegExp[];
  private readonly stemSuffixes: readonly string[];

  constructor(rule: TestFileRule) {
    this.extensions = rule.extensions;
    this.directoryNames = new Set(rule.directory_names);
    this.directorySuffixes = rule.directory_suffixes;
    this.basenamePatterns = rule.basename_patterns.map(
      (pattern) => new RegExp(pattern),
    );
    this.stemSuffixes = rule.stem_suffixes;
  }

  matches(directories: readonly string[], basename: string): boolean {
    if (
      this.extensions.length > 0 &&
      !this.extensions.some((extension) => basename.endsWith(extension))
    ) {
      return false;
    }

    if (directories.some((segment) => this.directoryNames.has(segment))) {
      return true;
    }

    if (
      directories.some((segment) =>
        this.directorySuffixes.some((suffix) => segment.endsWith(suffix)),
      )
    ) {
      return true;
    }

    if (this.basenamePatterns.some((pattern) => pattern.test(basename))) {
      return true;
    }

    const stem = this.stemOf(basename);

    return this.stemSuffixes.some((suffix) => stem.endsWith(suffix));
  }

  private stemOf(basename: string): string {
    const dot = basename.lastIndexOf(".");

    return dot > 0 ? basename.slice(0, dot) : basename;
  }
}

export class LanguageBehaviour {
  private readonly testRules: readonly TestFileMatcher[];
  private readonly supertypes: ReadonlySet<string>;
  private readonly privates: ReadonlySet<string>;
  private readonly published: ReadonlySet<string>;

  constructor(rules: readonly LanguageRule[]) {
    this.testRules = rules.flatMap((rule) =>
      (rule.test_files ?? []).map((test) => new TestFileMatcher(test)),
    );
    this.published = new Set(rules.map((rule) => rule.name));
    this.supertypes = new Set(
      rules.filter((rule) => rule.supertype_links === true).map((r) => r.name),
    );
    this.privates = new Set(
      rules.filter((rule) => rule.private_imports === true).map((r) => r.name),
    );
  }

  isTestFile(relativePath: string): boolean {
    const segments = relativePath.split("/");
    const basename = segments[segments.length - 1] as string;
    const directories = segments.slice(0, -1);

    return this.testRules.some((rule) => rule.matches(directories, basename));
  }

  publishes(language: string): boolean {
    return this.published.has(language);
  }

  linksSupertypes(language: string): boolean {
    return this.supertypes.has(language);
  }

  checksPrivateImports(language: string): boolean {
    return this.privates.has(language);
  }
}
