import { LimiterService, type listPullRequests } from "@recognizer/core";
import { ForgeAdapter } from "../../src/adapters/git/forge-adapter.js";
import type { Io } from "../../src/cli.js";
import type { Program } from "./io/processes.js";

export interface ForgePullRequest {
  number: number;
  title: string;
  headRefName: string;
  headRefOid: string;
  author: { login: string };
  updatedAt: string;
  isDraft: boolean;
  statusCheckRollup: unknown[];
}

export interface ForgeState {
  mode?: "ok" | "missing" | "signed-out" | "failed";
  detail?: string;
  pullRequests?: ForgePullRequest[];
}

const SIGNED_OUT = "To get started with GitHub CLI, please run:  gh auth login";

export function forgeProgram(state: ForgeState = {}): Program {
  return (call) => {
    const mode = state.mode ?? "ok";

    if (mode === "missing") {
      return { started: false, status: null, stdout: "", stderr: "" };
    }

    if (mode === "signed-out") {
      return {
        started: true,
        status: 4,
        stdout: "",
        stderr: `${SIGNED_OUT}\n`,
      };
    }

    if (mode === "failed") {
      return {
        started: true,
        status: 1,
        stdout: "",
        stderr: `${state.detail ?? "gh failed"}\n`,
      };
    }

    const [group, verb] = call.args;

    if (group !== "pr" || verb !== "list") {
      return { started: true, status: 1, stdout: "", stderr: "" };
    }

    const fields = (call.args[call.args.indexOf("--json") + 1] ?? "").split(
      ",",
    );
    const limit = Number(call.args[call.args.indexOf("--limit") + 1]);
    const listed = (state.pullRequests ?? [])
      .slice(0, Number.isInteger(limit) ? limit : undefined)
      .map((pull) =>
        Object.fromEntries(
          fields.map((field) => [field, pull[field as keyof ForgePullRequest]]),
        ),
      );

    return {
      started: true,
      status: 0,
      stdout: `${JSON.stringify(listed)}\n`,
      stderr: "",
    };
  };
}

export function forgePorts(io: Io): Parameters<typeof listPullRequests>[0] {
  return {
    forge: new ForgeAdapter(io),
    limiter: new LimiterService(1),
  } as unknown as Parameters<typeof listPullRequests>[0];
}
