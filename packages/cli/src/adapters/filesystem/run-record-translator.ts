import type {
  RunEntry as CoreRunEntry,
  RunPhase as CoreRunPhase,
  RunRecord as CoreRunRecord,
  PhaseName,
} from "@recognizer/core";
import type {
  RunEntry as DocumentRunEntry,
  RunPhase as DocumentRunPhase,
  RunRecord as DocumentRunRecord,
} from "../../run-log.js";
import { diagnosisDocumentOf, diagnosisOf } from "./diagnosis-translator.js";

function entryDocumentOf(entry: CoreRunEntry): DocumentRunEntry {
  const { diagnosis, ...rest } = entry;

  return {
    ...rest,
    ...(diagnosis === undefined
      ? {}
      : { diagnosis: diagnosisDocumentOf(diagnosis) }),
  };
}

function phaseDocumentOf(phase: CoreRunPhase): DocumentRunPhase {
  return {
    ...phase,
    entries: phase.entries.map(entryDocumentOf),
  };
}

export function runDocumentOf(record: CoreRunRecord): DocumentRunRecord {
  const { entries, phases, skipped, ...rest } = record;

  return {
    ...rest,
    arguments: [...rest.arguments],
    ...(skipped === undefined ? {} : { skipped: [...skipped] }),
    ...(entries === undefined ? {} : { entries: entries.map(entryDocumentOf) }),
    ...(phases === undefined ? {} : { phases: phases.map(phaseDocumentOf) }),
  };
}

function entryDomainOf(entry: DocumentRunEntry): CoreRunEntry {
  const { diagnosis, ...rest } = entry;

  return {
    ...rest,
    ...(diagnosis === undefined ? {} : { diagnosis: diagnosisOf(diagnosis) }),
  };
}

type CurrentDocumentPhase = DocumentRunPhase & { phase: PhaseName };

function isCurrentPhase(
  phase: DocumentRunPhase,
): phase is CurrentDocumentPhase {
  return phase.phase !== "structure";
}

function phaseDomainOf(phase: CurrentDocumentPhase): CoreRunPhase {
  return {
    ...phase,
    entries: phase.entries.map(entryDomainOf),
  };
}

export function runDomainOf(document: DocumentRunRecord): CoreRunRecord {
  const { entries, phases, structure_ms: _structureMs, ...rest } = document;

  return {
    ...rest,
    ...(entries === undefined ? {} : { entries: entries.map(entryDomainOf) }),
    ...(phases === undefined
      ? {}
      : { phases: phases.filter(isCurrentPhase).map(phaseDomainOf) }),
  };
}
