import type {
  KeySubject,
  KeyVerb,
} from "../../../domain/configuration/key-edits.value-object.js";

export interface EditKeyRequest {
  subject: KeySubject;
  root: string;
  verb: KeyVerb;
  key: string;
  value?: string;
}

export type EditKeyOutcome =
  | { status: "ok"; lines: string[] }
  | { status: "absent" }
  | { status: "refused"; key: string; reason: string; suffix: string }
  | { status: "missing"; reason: string }
  | { status: "skipped"; lines: string[]; paths: string[]; why: string };

export interface EditKey {
  execute(request: EditKeyRequest): EditKeyOutcome;
}
