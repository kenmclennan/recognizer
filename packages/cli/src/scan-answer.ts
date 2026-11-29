import validate from "./generated/scan-answer-validator.js";

export const ANSWER_POLL_MS = 250;

export interface DescribeAnswer {
  version: 1;
  run_id: string;
  describe: boolean;
}

export function parseAnswer(text: string): DescribeAnswer | null {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }

  return validate(value) ? (value as unknown as DescribeAnswer) : null;
}
