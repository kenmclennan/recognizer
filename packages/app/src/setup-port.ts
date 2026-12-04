import type {
  ApplyEvent,
  DoctorReport,
  DroppedRunner,
  PlannedChange,
  RecommendationWire,
  SetupChoices,
  SurveyWire,
  TryEvent,
} from "recognizer";
import type { SetupLine } from "./setup-progress";

export type DoctorRead =
  | { status: "ok"; report: DoctorReport }
  | { status: "unavailable"; reason: string };

export type SetupSurveyRead =
  | { status: "ok"; run: string; survey: SurveyWire; doctor: DoctorRead }
  | { status: "unavailable"; reason: string };

export type RecommendRead =
  | {
      status: "proposal";
      output: RecommendationWire;
      costUsd: number | null;
      durationMs: number | null;
      denials: number;
    }
  | {
      status: "failed";
      reason: string;
      subtype: string | null;
      costUsd: number | null;
      durationMs: number | null;
    }
  | { status: "cancelled" }
  | { status: "refused"; reason: string }
  | { status: "unavailable"; reason: string };

export type ApplyResultEvent = Extract<ApplyEvent, { event: "result" }>;

export type TryResultEvent = Extract<TryEvent, { event: "result" }>;

export type SetupPreview = {
  changes: PlannedChange[];
  dropped: DroppedRunner[];
  rehearsal: PlannedChange[];
};

export type SetupPort = {
  survey(
    extract: boolean,
    onLine: (line: SetupLine) => void,
  ): Promise<SetupSurveyRead>;
  recommend(
    run: string,
    onLine: (line: string) => void,
  ): Promise<RecommendRead>;
  apply(
    choices: SetupChoices,
    onEvent: (event: ApplyEvent) => void,
  ): Promise<ApplyResultEvent>;
  tryRunners(
    choices: SetupChoices,
    onEvent: (event: TryEvent) => void,
  ): Promise<TryResultEvent>;
  preview(run: string, choices: SetupChoices): Promise<SetupPreview>;
  stop(): Promise<void>;
};
