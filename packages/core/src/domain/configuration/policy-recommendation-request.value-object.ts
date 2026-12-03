import type { AssistantAllow } from "./assistant.port.js";
import { POLICY_RECOMMENDATION_SCHEMA } from "./policy-card.value-object.js";
import type { Survey } from "./setup-survey.value-object.js";

export class PolicyRecommendationRequest {
  private static readonly INSTRUCTIONS = [
    "You recommend policy entries for the repository in the current directory, to be written into .recognizer/policy.yaml. A person accepts or rejects each one; you write nothing.",
    "",
    "Read the repository's code and its imports with `recognizer uses <module>` and `recognizer used-by <module>`, then answer with one JSON object that has an `entries` list.",
    "",
    "Each entry is one of three kinds:",
    "",
    '- `{ "kind": "ignore", "globs": [...], "why": "...", "based_on": "..." }` leaves files out of the structure, such as generated code, scripts and fixtures.',
    '- `{ "kind": "entry", "paths": [...], "why": "...", "based_on": "..." }` names files that are entry points, so they are not reported as unused.',
    '- `{ "kind": "forbid", "\u0066rom": [...], "to": [...], "both": false, "why": "...", "based_on": "..." }` says files matching `from` must not import files matching `to`; set `both` to true when neither side may import the other.',
    "",
    "`why` is one plain sentence a reviewer can check. `based_on` names the files or imports you read, so the person can verify it. Never present a dependency direction as the tool's finding: it is your suggestion from the code. Do not state how many imports break a rule today; recognizer counts that itself.",
    "",
    "Recommend only what the code supports. An empty `entries` list is a valid answer.",
  ].join("\n");

  private static readonly ALLOW: AssistantAllow = {
    readsRepository: true,
    commands: [
      { command: "recognizer help", anyArguments: true },
      { command: "recognizer plugins", anyArguments: true },
      { command: "recognizer doctor", anyArguments: true },
      { command: "recognizer scan --extract", anyArguments: false },
      { command: "recognizer uses", anyArguments: true },
      { command: "recognizer used-by", anyArguments: true },
    ],
  };

  private constructor(private readonly survey: Survey) {}

  static about(survey: Survey): PolicyRecommendationRequest {
    return new PolicyRecommendationRequest(survey);
  }

  prompt(): string {
    return `${PolicyRecommendationRequest.INSTRUCTIONS}\n\nThe setup survey of this repository:\n\n${JSON.stringify(this.survey, null, 2)}\n`;
  }

  schema(): string {
    return JSON.stringify(POLICY_RECOMMENDATION_SCHEMA);
  }

  allow(): AssistantAllow {
    return PolicyRecommendationRequest.ALLOW;
  }
}
