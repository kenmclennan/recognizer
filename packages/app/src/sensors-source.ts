import { type PolicyRuleFields, PolicyRules } from "@recognizer/core";
import { invoke } from "@tauri-apps/api/core";
import type { PlannedWork } from "./estimate-text";
import type { RepositoryStateHolder } from "./repository-state-holder";
import {
  installedSensorsOf,
  storedResultsOf,
  unreadableReasonsOf,
} from "./repository-state-model";
import type { RepositoryStatePort } from "./repository-state-port";
import { coreReply } from "./scan-source";
import type {
  DescriberInEffect,
  SensorInputs,
  SensorsPort,
  WorkRequest,
} from "./sensor-run";

export type SensorsSourceDeps = {
  state: RepositoryStateHolder;
  results: RepositoryStatePort;
};

type WireInputs = Omit<SensorInputs, "policy"> & {
  policy: PolicyRuleFields[] | null;
};

export function createSensorsSource(deps: SensorsSourceDeps): SensorsPort {
  return {
    readResults: async (tests) => {
      return storedResultsOf(await deps.results.readResults(tests));
    },
    readTestsHash: async (known) =>
      coreReply<string | null>(
        await invoke<unknown>("core_call", {
          op: "tests.hash",
          args: { known },
        }),
      ),
    clearResults: (name) => deps.results.clearResults(name),
    inputs: async () => {
      const read = coreReply<WireInputs>(
        await invoke<unknown>("core_call", { op: "inputs.read", args: {} }),
      );

      return {
        ...read,
        policy:
          read.policy === null
            ? null
            : [...PolicyRules.fromFields(read.policy).rules],
      };
    },
    sensorList: async () => installedSensorsOf(await deps.state.latest()),
    rows: async () => (await deps.state.latest()).rows,
    held: async () =>
      Object.entries((await deps.state.latest()).results)
        .filter(([, held]) => held.results.length > 0)
        .map(([name]) => name),
    unreadable: async () => unreadableReasonsOf(await deps.state.latest()),
    rereadSensors: async () => {
      coreReply<null>(
        await invoke<unknown>("core_call", {
          op: "repository.reread",
          args: {},
        }),
      );
    },
    describer: () => invoke<DescriberInEffect>("describer_in_effect"),
    plannedWork: async ({ sensor, modules, suites }: WorkRequest) =>
      coreReply<PlannedWork | null>(
        await invoke<unknown>("core_call", {
          op: "sensor.work",
          args: { sensor, modules, suites },
        }),
      ),
  };
}
