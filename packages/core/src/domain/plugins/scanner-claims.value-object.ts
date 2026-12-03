import type { InstalledPlugin } from "./installed-plugin.entity.js";

export type ClaimingScanner = {
  readonly name: string;
  readonly manifest: { readonly languages?: readonly unknown[] };
};

export type ScannerChoice<S extends ClaimingScanner = InstalledPlugin> =
  | { readonly ok: true; readonly scanner: S }
  | {
      readonly ok: false;
      readonly reason: "not-installed" | "ambiguous-scanner" | "invalid-choice";
      readonly message: string;
      readonly claimants: string[];
    };

export class ScannerClaims<S extends ClaimingScanner> {
  constructor(private readonly scanners: readonly S[]) {}

  languageRules<T = { name: string }>(): T[] {
    return this.scanners.flatMap(
      (scanner) => (scanner.manifest.languages ?? []) as T[],
    );
  }

  claims(language: string): boolean {
    return this.languageRules<{ name: string }>().some(
      (rule) => rule.name === language,
    );
  }

  claimants(language: string): S[] {
    return this.scanners.filter((one) =>
      new ScannerClaims([one]).claims(language),
    );
  }

  choices(
    languages: readonly string[],
    named: Readonly<Record<string, string>>,
  ): ReadonlyMap<string, ScannerChoice<S>> {
    return new Map(
      languages.map((language) => [
        language,
        this.choose(language, named[language]),
      ]),
    );
  }

  choose(language: string, named: string | undefined): ScannerChoice<S> {
    const claimants = this.claimants(language);
    const names = claimants.map((one) => one.name);

    if (named !== undefined) {
      const installed = this.scanners.find((one) => one.name === named);

      if (installed === undefined) {
        return {
          ok: false,
          reason: "not-installed",
          message: `the config names the scanner ${named} for ${language} and recognizer-scan-${named} is not installed`,
          claimants: names,
        };
      }

      return new ScannerClaims([installed]).claims(language)
        ? { ok: true, scanner: installed }
        : {
            ok: false,
            reason: "invalid-choice",
            message: `the config names the scanner ${named} for ${language}, but its manifest does not claim ${language}`,
            claimants: names,
          };
    }

    if (claimants.length === 0) {
      return {
        ok: false,
        reason: "not-installed",
        message: `no installed scanner claims ${language}`,
        claimants: names,
      };
    }

    if (claimants.length > 1) {
      return {
        ok: false,
        reason: "ambiguous-scanner",
        message: `${names.join(" and ")} both claim ${language}: name one with recognizer config scanners.${language} <name>`,
        claimants: names,
      };
    }

    return { ok: true, scanner: claimants[0] as S };
  }
}
