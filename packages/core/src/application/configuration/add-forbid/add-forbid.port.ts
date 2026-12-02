export type AddForbidOutcome =
  | { status: "added" }
  | { status: "duplicate" }
  | { status: "invalid-yaml"; message: string }
  | { status: "refused"; reason: string };

export interface AddForbidRequest {
  root: string;
  from: string[];
  to: string[];
}

export interface AddForbid {
  execute(request: AddForbidRequest): AddForbidOutcome;
}
