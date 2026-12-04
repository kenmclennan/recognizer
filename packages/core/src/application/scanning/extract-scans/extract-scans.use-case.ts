import type { Extraction } from "../../../domain/extraction.js";
import { ScannerClaims } from "../../../domain/plugins/scanner-claims.value-object.js";
import type { CachedScan } from "../../../domain/scanning/cached-scan.value-object.js";
import { ExtractedScans } from "../../../domain/scanning/extracted-scans.value-object.js";
import { ExtractionRule } from "../../../domain/scanning/extraction-rule.specification.js";
import { ScanLanguage } from "../../../domain/scanning/scan-language.value-object.js";
import { ScannerProtocol } from "../../../domain/scanning/scanner-protocol.value-object.js";
import { ScannerRefusal } from "../../../domain/scanning/scanner-refusal.value-object.js";
import type {
  ExtractCall,
  ExtractOutcome,
  ExtractResult,
  ExtractScansInput,
  ScannerQueries,
} from "../../../domain/scanning/scanners.port.js";
import type { StructureRepository } from "../../../domain/scanning/structure.repository.js";
import type { ExtractScans } from "./extract-scans.port.js";

export interface ExtractionPorts {
  scanners: ScannerQueries;
  structure: StructureRepository;
}

export class ExtractScansUseCase implements ExtractScans {
  constructor(private readonly ports: ExtractionPorts) {}

  *extract(
    input: ExtractScansInput,
  ): Generator<ExtractCall, ExtractOutcome, ExtractResult> {
    const { scanners, structure } = this.ports;
    const { root, commit, modified, detected, limits, sink, recorder } = input;
    const choices = new ScannerClaims(input.scanners).choices(
      detected,
      input.named,
    );
    const cached = detected.map((language) => ({
      language,
      read: scanners.readCached(root, language),
    }));
    const corrupt = cached.flatMap(({ language, read }) =>
      read.kind === "corrupt" ? [read.gap(language)] : [],
    );

    if (corrupt.length > 0) {
      return { stopped: false, refused: corrupt };
    }

    const rule = ExtractionRule.of({
      force: input.force,
      commit,
      dirty: modified === true,
      languages: cached.map(({ language, read }) => ({
        language,
        cached: this.extractionOf(read),
      })),
    });
    const decision =
      rule.precheck() ??
      rule.conclude(
        new Map(
          [...choices].map(([language, choice]) => [
            language,
            choice.ok ? scanners.installedVersion(choice.scanner) : null,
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

      if (structure.discard(root, ScanLanguage.of(language))) {
        recorder.removed(file);
        sink.say(
          "stderr",
          `${language}: removed stale ${root.relative(file)}\n`,
        );
      }
    }

    const noted = new Set<string>();
    const failed = new Set<string>();

    for (const [language, choice] of choices) {
      const shown = root.relative(scanners.scanFile(root, language));

      if (!decision.run) {
        continue;
      }

      let scanned: ExtractResult;

      if (!choice.ok) {
        scanned = new ScannerRefusal(
          language,
          choice.reason,
          choice.message,
        ).result();
      } else {
        const outcome = ScannerProtocol.of(
          choice.scanner,
          scanners.currentProtocol(),
        ).outcome();

        if (!outcome.run) {
          scanned = new ScannerRefusal(
            language,
            outcome.reason,
            outcome.message,
          ).result();
        } else {
          if (outcome.note !== null && !noted.has(choice.scanner.name)) {
            noted.add(choice.scanner.name);
            sink.say("stderr", outcome.note);
          }

          scanned = yield {
            root,
            language,
            scanner: choice.scanner,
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
        structure.save(root, ScanLanguage.of(language), scanned.repository);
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

    return ExtractedScans.read(root, detected, failed, scanners).outcome();
  }

  private extractionOf(read: CachedScan): Extraction | null {
    switch (read.kind) {
      case "loaded":
        return read.repository.extractions[0] ?? null;
      case "absent":
      case "stale":
        return null;
      case "corrupt":
        throw read.refusal();
    }
  }
}
