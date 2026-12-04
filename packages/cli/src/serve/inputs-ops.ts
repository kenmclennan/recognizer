import {
  Baseline,
  type BaselineRepository,
  type KeyedFile,
  type PolicyRule,
  RepositoryRoot,
} from "@recognizer/core";
import {
  BASELINE_RELATIVE,
  BaselineAdapter,
  BaselineUnreadable,
} from "../adapters/filesystem/baseline-adapter.js";
import { ConfigAdapter } from "../adapters/filesystem/config-adapter.js";
import { PolicyAdapter } from "../adapters/filesystem/policy-adapter.js";
import { parsePolicy } from "../adapters/filesystem/policy-translator.js";
import { RepositoryChecksAdapter } from "../adapters/plugins/repository-checks-adapter.js";
import type { Io } from "../cli.js";
import { parseConfig } from "../config-parse.js";
import { InputError } from "../errors.js";
import { type ConfigWire, ConfigWireMapping } from "./config-wire.js";
import { describerRegistered, registeredNames } from "./refusals.js";

export interface InputsAnswer {
  configText: string | null;
  configHash: string;
  config: ConfigWire | null;
  configProblem: string | null;
  configDisplayName: string;
  policyDisplayName: string;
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

function readText(
  read: () => KeyedFile,
  label: string,
  refused: string[],
): { text: string | null; hash: string } {
  try {
    const text = read();

    return { text: text.present ? text.text : null, hash: text.hash ?? "" };
  } catch (error) {
    refused.push(`${label}: ${(error as Error).message}`);

    return { text: null, hash: "" };
  }
}

function readInput(
  read: () => KeyedFile,
  label: string,
  refused: string[],
): string | null {
  return readText(read, label, refused).text;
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
  root: RepositoryRoot,
  refused: string[],
): { value: string[] | null; problem: string | null } {
  try {
    const baseline = baselines.load(root);

    return {
      value: baseline.present
        ? baseline.entries.map((entry) => Baseline.keyOf(entry))
        : null,
      problem: null,
    };
  } catch (error) {
    if (error instanceof BaselineUnreadable) {
      refused.push(`${BASELINE_RELATIVE}: ${error.reason}`);

      return { value: null, problem: null };
    }

    return { value: null, problem: problemOf(error) };
  }
}

export function readPolicy(io: Io, root: string): PolicyRule[] | null {
  const text = readInput(
    () => new PolicyAdapter(io).load(RepositoryRoot.of(root)),
    `${RepositoryRoot.FOLDER}/policy.yaml`,
    [],
  );

  return parsed(text, parsePolicy).value;
}

export function readInputs(io: Io, root: string): InputsAnswer {
  const refused: string[] = [];
  const checks = new RepositoryChecksAdapter(io);
  const configRead = readText(
    () => new ConfigAdapter(io, "all").load(RepositoryRoot.of(root)),
    `${RepositoryRoot.FOLDER}/config.yaml`,
    refused,
  );
  const configText = configRead.text;
  const policyText = readInput(
    () => new PolicyAdapter(io).load(RepositoryRoot.of(root)),
    `${RepositoryRoot.FOLDER}/policy.yaml`,
    refused,
  );
  const config = parsed(configText, (text) => parseConfig(text));
  const policy = parsed(policyText, parsePolicy);
  const baseline = readBaseline(
    new BaselineAdapter(io),
    RepositoryRoot.of(root),
    refused,
  );
  let registeredSensors: string[] = [];
  let describer = false;

  try {
    registeredSensors = registeredNames(io, root);
    describer = describerRegistered(io);
  } catch (error) {
    refused.push(`plugin registrations: ${(error as Error).message}`);
  }

  return {
    configText,
    configHash: configRead.hash,
    config:
      config.value === null ? null : new ConfigWireMapping(config.value).wire(),
    configProblem: config.problem,
    configDisplayName: checks.configDisplayName,
    policyDisplayName: checks.policyDisplayName,
    registeredSensors,
    describerRegistered: describer,
    policy: policy.value,
    policyProblem: policy.problem,
    baseline: baseline.value,
    baselineProblem: baseline.problem,
    refused,
  };
}
