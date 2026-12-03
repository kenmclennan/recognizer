import validate from "../../generated/scan-answer-validator.js";

export interface DescribeAnswer {
  version: 1;
  run_id: string;
  describe: boolean;
}

export function parseAnswer(
  text: string,
  source = "the describe answer",
): DescribeAnswer {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `${source} is not JSON: ${(error as Error).message}; remove it`,
    );
  }

  if (!validate(value)) {
    throw new Error(
      `${source} does not match the describe answer schema; remove it`,
    );
  }

  return value as unknown as DescribeAnswer;
}
