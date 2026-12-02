import { ExtractionRule } from "../../../domain/extraction-rule.js";
import type { PhaseRecorder } from "../../../domain/phase-recorder.js";
import { Repository } from "../../../domain/repository.js";
import { entryFrom } from "../../../domain/run-log-record.js";
import type { ScanSink } from "../../../domain/scan-sink.js";
import type { PluginLimits } from "../../../domain/shared/process.port.js";
import { languageChoices } from "../../plugins/scanner-choices.js";
import { scannerProtocolOutcome } from "../../plugins/scanner-protocol-outcome.js";
import type { ExtractCall, ExtractResult } from "../ports/scanners.js";
import type { ScanningQueries } from "./scanning-ports.js";

export interface ExtractScansInput {
  root: string;
  force: boolean;
  commit: string | null;
  modified: boolean | null;
  detected: string[];
  named: Record<string, string>;
  limits: PluginLimits;
  sink: ScanSink;
  recorder: PhaseRecorder;
}

export type ExtractOutcome =
  | { stopped: true }
  | { stopped: false; repository: Repository; missing: string[] };

function relativeTo(root: string, file: string): string {
  const prefix = root.endsWith("/") ? root : `${root}/`;

  return file.startsWith(prefix) ? file.slice(prefix.length) : file;
}

function unchosen(
  language: string,
  { reason, message }: { reason: string; message: string },
): ExtractResult {
  const entry = entryFrom(language, {
    command: [],
    status: null,
    stderr: "",
    duration_ms: 0,
    reason: `${reason} - ${message}`,
  });

  return { ok: false, entry, reason, message };
}

export function* extractProcess(
  ports: ScanningQueries,
  input: ExtractScansInput,
): Generator<ExtractCall, ExtractOutcome, ExtractResult> {
  const { scanners, structure } = ports;
  const { root, commit, modified, detected, limits, sink, recorder } = input;
  const choices = languageChoices(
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

    if (structure.discard(root, language)) {
      recorder.removed(file);
      sink.say(
        "stderr",
        `${language}: removed stale ${relativeTo(root, file)}\n`,
      );
    }
  }

  const noted = new Set<string>();
  const failed = new Set<string>();

  for (const [language, choice] of choices) {
    const shown = relativeTo(root, scanners.scanFile(root, language));

    if (!decision.run) {
      continue;
    }

    let scanned: ExtractResult;

    if (!choice.ok) {
      scanned = unchosen(language, choice);
    } else {
      const outcome = scannerProtocolOutcome(
        choice.scanner,
        scanners.currentProtocol(),
      );

      if (!outcome.run) {
        scanned = unchosen(language, outcome);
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
      structure.save(root, language, scanned.repository);
      recorder.entry(
        extract,
        scanned.entry,
        { modules: scanned.modules, edges: scanned.edges },
        shown,
      );

      continue;
    }

    sink.say("stderr", `${language}: ${scanned.reason} - ${scanned.message}\n`);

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
