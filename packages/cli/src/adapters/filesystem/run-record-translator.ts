import type {
  RunEntry as CoreRunEntry,
  RunPhase as CoreRunPhase,
  RunRecord as CoreRunRecord,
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
    phase: phase.phase === "analysis" ? "structure" : phase.phase,
    entries: phase.entries.map(entryDocumentOf),
  };
}

export function runDocumentOf(record: CoreRunRecord): DocumentRunRecord {
  const { entries, phases, analysis_ms, ...rest } = record;

  return {
    ...rest,
    ...(entries === undefined ? {} : { entries: entries.map(entryDocumentOf) }),
    ...(phases === undefined ? {} : { phases: phases.map(phaseDocumentOf) }),
    ...(analysis_ms === undefined ? {} : { structure_ms: analysis_ms }),
  };
}

function entryDomainOf(entry: DocumentRunEntry): CoreRunEntry {
  const { diagnosis, ...rest } = entry;

  return {
    ...rest,
    ...(diagnosis === undefined ? {} : { diagnosis: diagnosisOf(diagnosis) }),
  };
}

function phaseDomainOf(phase: DocumentRunPhase): CoreRunPhase {
  return {
    ...phase,
    phase: phase.phase === "structure" ? "analysis" : phase.phase,
    entries: phase.entries.map(entryDomainOf),
  };
}

export function runDomainOf(document: DocumentRunRecord): CoreRunRecord {
  const { entries, phases, structure_ms, ...rest } = document;

  return {
    ...rest,
    ...(entries === undefined ? {} : { entries: entries.map(entryDomainOf) }),
    ...(phases === undefined ? {} : { phases: phases.map(phaseDomainOf) }),
    ...(structure_ms === undefined ? {} : { analysis_ms: structure_ms }),
  };
}
