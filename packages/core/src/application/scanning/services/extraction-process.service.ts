import type { ConfigRepository } from "../../../domain/configuration/config.repository.js";
import {
  type ScannerChoice,
  ScannerClaims,
} from "../../../domain/plugins/scanner-claims.value-object.js";
import { Repository } from "../../../domain/repository.js";
import { TimedEntry } from "../../../domain/run/run-record.value-object.js";
import type {
  ExtractOutcome,
  ExtractScansInput,
} from "../../../domain/scanning/extraction-request.value-object.js";
import { ExtractionRule } from "../../../domain/scanning/extraction-rule.specification.js";
import { ScannerProtocol } from "../../../domain/scanning/scanner-protocol.value-object.js";
import type {
  ExtractCall,
  ExtractResult,
  InstalledScanner,
  ScannerQueries,
} from "../../../domain/scanning/scanners.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { StructureRepository } from "../../../domain/structure-repository.js";

export interface ExtractionPorts {
  scanners: ScannerQueries;
  structure: StructureRepository;
  config: ConfigRepository;
}

export class ExtractionProcessService {
  constructor(private readonly ports: ExtractionPorts) {}

  *steps(
    input: ExtractScansInput,
  ): Generator<ExtractCall, ExtractOutcome, ExtractResult> {
    const { scanners, structure } = this.ports;
    const { root, commit, modified, detected, limits, sink, recorder } = input;
    const choices = this.choicesFor(
      detected,
      scanners.installedPlugins(),
      input.named,
    );
    const rule = ExtractionRule.of({
      force: input.force,
      commit,
      dirty: modified === true,
      languages: detected.map((language) => ({
        language,
        cached: scanners.cachedExtraction(root, language),
      })),
    });
    const decision =
      rule.precheck() ??
      rule.conclude(
        new Map(
          [...choices].map(([language, choice]) => [
            language,
            choice.ok ? scanners.installedVersion(choice.scanner.name) : null,
          ]),
        ),
      );
    const extract = recorder.start("extract");

    sink.emit({
      type: "phase",
      phase: "extract",
      detail: decision.run
        ? {
            state: "run",
            commit,
            reason: decision.reason,
            languages: detected,
          }
        : { state: "current", commit: decision.commit },
    });

    if (!decision.run) {
      sink.human("stdout", `scans current at ${decision.commit}\n`);
    }

    for (const language of scanners.cachedLanguages(root)) {
      if (detected.includes(language)) {
        continue;
      }

      const file = scanners.scanFile(root, language);

      if (structure.discard(root.value, language)) {
        recorder.removed(file);
        sink.say(
          "stderr",
          `${language}: removed stale ${this.relativeTo(root, file)}\n`,
        );
      }
    }

    const noted = new Set<string>();
    const failed = new Set<string>();

    for (const [language, choice] of choices) {
      const shown = this.relativeTo(root, scanners.scanFile(root, language));

      if (!decision.run) {
        continue;
      }

      let scanned: ExtractResult;

      if (!choice.ok) {
        scanned = this.unchosen(language, choice);
      } else {
        const outcome = ScannerProtocol.of(
          choice.scanner,
          scanners.currentProtocol(),
        ).outcome();

        if (!outcome.run) {
          scanned = this.unchosen(language, outcome);
        } else {
          if (outcome.note !== null && !noted.has(choice.scanner.name)) {
            noted.add(choice.scanner.name);
            sink.say("stderr", outcome.note);
          }

          scanned = yield {
            root,
            language,
            scanner: choice.scanner.name,
            commit,
            modified,
            limits,
            onEvent: (name, data) => {
              sink.emit({ type: "plugin", phase: "extract", name, data });
            },
            say: sink.say,
          };
        }
      }

      if (sink.stopped) {
        return { stopped: true };
      }

      if (scanned.ok) {
        structure.save(root.value, language, scanned.repository);
        recorder.entry(
          extract,
          scanned.entry,
          { modules: scanned.modules, edges: scanned.edges },
          shown,
        );

        continue;
      }

      sink.say(
        "stderr",
        `${language}: ${scanned.reason} - ${scanned.message}\n`,
      );

      failed.add(language);

      recorder.entry(extract, scanned.entry);
    }

    const parts: Repository[] = [];
    const missing: string[] = [];

    for (const language of detected) {
      const cached = failed.has(language)
        ? null
        : scanners.readCached(root, language);

      if (cached === null) {
        missing.push(language);
      } else {
        parts.push(cached);
      }
    }

    return { stopped: false, repository: Repository.join(parts), missing };
  }

  private choicesFor(
    languages: readonly string[],
    installed: readonly InstalledScanner[],
    named: Record<string, string>,
  ): ReadonlyMap<string, ScannerChoice<InstalledScanner>> {
    const claims = new ScannerClaims(installed);

    return new Map(
      languages.map((language) => [
        language,
        claims.choose(language, named[language]),
      ]),
    );
  }

  private relativeTo(root: RepositoryRoot, file: string): string {
    const prefix = root.value.endsWith("/") ? root.value : `${root.value}/`;

    return file.startsWith(prefix) ? file.slice(prefix.length) : file;
  }

  private unchosen(
    language: string,
    { reason, message }: { reason: string; message: string },
  ): ExtractResult {
    const entry = TimedEntry.of(language, {
      command: [],
      status: null,
      stderr: "",
      duration_ms: 0,
      reason: `${reason} - ${message}`,
    }).entry();

    return { ok: false, entry, reason, message };
  }
}
