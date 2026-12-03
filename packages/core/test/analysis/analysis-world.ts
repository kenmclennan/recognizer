import {
  type CheckReport,
  type CheckRepositoryPorts,
  CheckRepositoryUseCase,
  type CheckRequest,
  PluginName,
  type PolicyRule,
  Repository,
  PolicyRule as Rule,
  type Say,
  SensorResultsWiring,
  STRUCTURE_SENSOR_NAME,
} from "../../src/index.js";
import { createFakes, type Fakes } from "../fakes/container.js";
import { edge, repositoryWith } from "../fakes/dependency-of.js";

export const ROOT = "/r";
export const POLICY = "/r/.recognizer/policy.yaml";
export const BASELINE = ROOT;

export const FORBID: PolicyRule = Rule.of({
  type: "forbid",
  pattern: "a/** -> b/**",
  from: ["a/**"],
  to: ["b/**"],
});

export function breaching(commit: string | null = null): Repository {
  const base = repositoryWith(
    ["a/x.py", "b/y.py"],
    [edge("a/x.py", "b/y.py", 3)],
  );

  return Repository.of({
    ...base,
    extractions: base.extractions.map((extraction) => ({
      ...extraction,
      commit,
      modified: commit === null ? null : false,
    })),
  });
}

export type CheckPorts = CheckRepositoryPorts;

export function checkRepository(
  ports: CheckPorts,
  say: Say,
  request: CheckRequest,
  repository: Repository,
): CheckReport {
  return new CheckRepositoryUseCase(ports).check(say, request, repository);
}

export function checkPortsOf(fakes: Fakes): CheckPorts {
  return {
    analysis: fakes.analysis,
    policy: fakes.policy,
    baselines: fakes.baseline,
    languages: fakes.languages,
    results: new SensorResultsWiring(fakes).reader(),
    builtInSensor: PluginName.of(STRUCTURE_SENSOR_NAME),
  };
}

export function requestOf(overrides: Partial<CheckRequest> = {}): CheckRequest {
  return {
    root: ROOT,
    policyFile: POLICY,
    flags: { baseline: undefined, update: false, init: false },
    named: [],
    ...overrides,
  };
}

export function worldOf(): { fakes: Fakes; say: Say; said: string[] } {
  const fakes = createFakes();
  const said: string[] = [];

  fakes.policy.held = [FORBID];

  return {
    fakes,
    said,
    say: (_stream, text) => {
      said.push(text);
    },
  };
}
