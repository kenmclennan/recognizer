export interface SetupAssistantText {
  readonly program: string;
  readonly signed_out_reason: string;
  readonly signed_out_markers: string[];
  readonly limit_markers: string[];
}

export const SETUP_ASSISTANT_TEXT: SetupAssistantText = {
  program: "the assistant",
  signed_out_reason:
    "The assistant is not signed in. Sign it in from a terminal, then try again.",
  signed_out_markers: ["not logged in"],
  limit_markers: ["usage limit", "rate limit"],
};
