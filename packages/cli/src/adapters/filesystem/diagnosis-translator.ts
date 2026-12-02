import type { Diagnosis } from "@recognizer/core";
import type { DocumentDiagnosis } from "./findings-document-types.js";

export function diagnosisOf(document: DocumentDiagnosis): Diagnosis {
  const { failing, ...rest } = document;

  return {
    ...rest,
    ...(failing === undefined
      ? {}
      : {
          failing: {
            names: [...failing.names],
            ...(failing.count === undefined ? {} : { count: failing.count }),
          },
        }),
  };
}

export function diagnosisDocumentOf(diagnosis: Diagnosis): DocumentDiagnosis {
  const { failing, ...rest } = diagnosis;

  return {
    ...rest,
    ...(failing === undefined
      ? {}
      : { failing: { ...failing, names: [...failing.names] } }),
  };
}
