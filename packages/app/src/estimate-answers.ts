import type { EstimateAnswer, EstimateRequest } from "./estimate-text";

export type EstimateAnswers = {
  ask(request: EstimateRequest, stamp?: string): void;
  answerFor(request: EstimateRequest, stamp?: string): EstimateAnswer | null;
  hasFailed(request: EstimateRequest, stamp?: string): boolean;
  hasNoneToShow(request: EstimateRequest, stamp?: string): boolean;
};

const KEPT = 32;

function keyOf(request: EstimateRequest, stamp: string): string {
  return `${stamp}|${JSON.stringify(request)}`;
}

export function createEstimateAnswers(
  estimate: (request: EstimateRequest) => Promise<EstimateAnswer>,
  changed: () => void,
): EstimateAnswers {
  const answers = new Map<string, EstimateAnswer>();
  const asked = new Set<string>();
  const failed = new Set<string>();
  let last: EstimateAnswer | null = null;
  let lastFailed = false;

  return {
    ask(request, stamp = "") {
      const key = keyOf(request, stamp);

      if (asked.has(key)) {
        return;
      }

      asked.add(key);

      estimate(request)
        .then((answer) => {
          answers.set(key, answer);
          last = answer;
          lastFailed = false;

          if (answers.size > KEPT) {
            const oldest = answers.keys().next().value as string;

            answers.delete(oldest);
            asked.delete(oldest);
          }

          changed();
        })
        .catch(() => {
          failed.add(key);
          lastFailed = true;

          if (last === null) {
            changed();
          }

          if (failed.size > KEPT) {
            const oldest = failed.values().next().value as string;

            failed.delete(oldest);
            asked.delete(oldest);
          }
        });
    },
    answerFor(request, stamp = "") {
      return answers.get(keyOf(request, stamp)) ?? last;
    },
    hasFailed(request, stamp = "") {
      return failed.has(keyOf(request, stamp));
    },
    hasNoneToShow(request, stamp = "") {
      const key = keyOf(request, stamp);

      return failed.has(key) || (lastFailed && !answers.has(key));
    },
  };
}
