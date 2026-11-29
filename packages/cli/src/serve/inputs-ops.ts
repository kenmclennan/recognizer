import {
  type BaselineRepository,
  identityKey,
  type PolicyRule,
} from "@recognizer/core";
import {
  BASELINE_RELATIVE,
  BaselineAdapter,
  BaselineUnreadable,
  baselineFile,
} from "../adapters/filesystem/baseline-adapter.js";
import { parsePolicy } from "../adapters/filesystem/policy-translator.js";
import type { Io } from "../cli.js";
import { type Config, configFile, policyFile } from "../config.js";
import { parseConfig } from "../config-parse.js";
import { InputError } from "../errors.js";
import { describerRegistered, registeredNames } from "./refusals.js";

export interface InputsAnswer {
  configText: string | null;
  config: Config | null;
  configProblem: string | null;
  registeredSensors: string[];
  describerRegistered: boolean;
  policy: PolicyRule[] | null;
  policyProblem: string | null;
  baseline: string[] | null;
  baselineProblem: string | null;
  refused: string[];
}

function problemOf(error: unknown): string {
  return error instanceof InputError
    ? [...new Set(error.messages)].join("; ")
    : (error as Error).message;
}

function readInput(
  io: Io,
  path: string,
  label: string,
  refused: string[],
): string | null {
  if (!io.exists(path)) {
    return null;
  }

  try {
    return io.readFile(path);
  } catch (error) {
    refused.push(`${label}: ${(error as Error).message}`);

    return null;
  }
}

function parsed<T>(
  text: string | null,
  parse: (text: string) => T,
): { value: T | null; problem: string | null } {
  if (text === null) {
    return { value: null, problem: null };
  }

  try {
    return { value: parse(text), problem: null };
  } catch (error) {
    return { value: null, problem: problemOf(error) };
  }
}

function readBaseline(
  baselines: BaselineRepository,
  path: string,
  refused: string[],
): { value: string[] | null; problem: string | null } {
  if (!baselines.exists(path)) {
    return { value: null, problem: null };
  }

  try {
    return { value: baselines.read(path).map(identityKey), problem: null };
  } catch (error) {
    if (error instanceof BaselineUnreadable) {
      refused.push(`${BASELINE_RELATIVE}: ${error.reason}`);

      return { value: null, problem: null };
    }

    return { value: null, problem: problemOf(error) };
  }
}

export function readPolicy(io: Io, root: string): PolicyRule[] | null {
  const text = readInput(io, policyFile(root), ".recognizer/policy.yaml", []);

  return parsed(text, parsePolicy).value;
}

export function readInputs(io: Io, root: string): InputsAnswer {
  const refused: string[] = [];
  const configText = readInput(
    io,
    configFile(root),
    ".recognizer/config.yaml",
    refused,
  );
  const policyText = readInput(
    io,
    policyFile(root),
    ".recognizer/policy.yaml",
    refused,
  );
  const config = parsed(configText, (text) => parseConfig(text));
  const policy = parsed(policyText, parsePolicy);
  const baseline = readBaseline(
    new BaselineAdapter(io),
    baselineFile(root),
    refused,
  );

  return {
    configText,
    config: config.value,
    configProblem: config.problem,
    registeredSensors: registeredNames(io, root),
    describerRegistered: describerRegistered(io),
    policy: policy.value,
    policyProblem: policy.problem,
    baseline: baseline.value,
    baselineProblem: baseline.problem,
    refused,
  };
}
