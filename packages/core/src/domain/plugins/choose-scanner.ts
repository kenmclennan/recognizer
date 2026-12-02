import type { InstalledPlugin } from "./installed-plugin.js";

export type ClaimingScanner = {
  name: string;
  manifest: { languages?: readonly unknown[] };
};

export function languageRulesOf<T = { name: string }>(
  scanners: readonly ClaimingScanner[],
): T[] {
  return scanners.flatMap(
    (scanner) => (scanner.manifest.languages ?? []) as T[],
  );
}

export function claimsLanguage(
  scanner: ClaimingScanner,
  language: string,
): boolean {
  return languageRulesOf<{ name: string }>([scanner]).some(
    (rule) => rule.name === language,
  );
}

export type ScannerChoice<S extends ClaimingScanner = InstalledPlugin> =
  | { ok: true; scanner: S }
  | {
      ok: false;
      reason: "not-installed" | "ambiguous-scanner" | "invalid-choice";
      message: string;
      claimants: string[];
    };

export function chooseScanner<S extends ClaimingScanner>(
  language: string,
  scanners: readonly S[],
  named: string | undefined,
): ScannerChoice<S> {
  const claimants = scanners.filter((one) => claimsLanguage(one, language));
  const names = claimants.map((one) => one.name);

  if (named !== undefined) {
    const installed = scanners.find((one) => one.name === named);

    if (installed === undefined) {
      return {
        ok: false,
        reason: "not-installed",
        message: `the config names the scanner ${named} for ${language} and recognizer-scan-${named} is not installed`,
        claimants: names,
      };
    }

    return claimsLanguage(installed, language)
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
