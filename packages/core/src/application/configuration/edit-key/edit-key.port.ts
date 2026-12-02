import type {
  KeySubject,
  KeyVerb,
} from "../../../domain/configuration/key-edits.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface EditKeyRequest {
  subject: KeySubject;
  root: RepositoryRoot;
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
