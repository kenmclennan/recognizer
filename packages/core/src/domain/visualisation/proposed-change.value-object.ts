import { InvalidRequest } from "../invalid-request.js";
import {
  type ProposedKind,
  View,
  type ViewProposedChange,
} from "./view.entity.js";

export class ProposedChange {
  private static readonly MODULE_PATH = /^(?!\.\/)(?!\/)[^\\]*[^\\/]$/;

  private constructor(readonly entry: ViewProposedChange) {}

  static of(
    kindText: string,
    target: string,
    from: string | undefined,
  ): ProposedChange {
    return target.includes("#")
      ? ProposedChange.ofMember(kindText, target, from)
      : ProposedChange.ofModule(kindText, target, from);
  }

  static ofModule(
    kindText: string,
    module: string,
    from: string | undefined,
  ): ProposedChange {
    const kind = ProposedChange.kindOf(kindText);

    if (!ProposedChange.MODULE_PATH.test(module)) {
      throw new InvalidRequest([`not a file path: ${module}`]);
    }

    if (!View.movesKind(kind)) {
      if (from !== undefined) {
        throw new InvalidRequest([`--from does not apply to ${kind}`]);
      }

      return new ProposedChange({ module, kind });
    }

    if (from === undefined) {
      throw new InvalidRequest([
        `${kind} needs --from <path> naming where it was`,
      ]);
    }

    if (!ProposedChange.MODULE_PATH.test(from)) {
      throw new InvalidRequest([`not a file path: ${from}`]);
    }

    if (from === module) {
      throw new InvalidRequest(["--from must differ from the file"]);
    }

    return new ProposedChange({ module, kind, from });
  }

  static ofMember(
    kindText: string,
    reference: string,
    from: string | undefined,
  ): ProposedChange {
    const kind = ProposedChange.kindOf(kindText);
    const split = View.splitMemberReference(reference);

    if (split === null || !ProposedChange.MODULE_PATH.test(split.module)) {
      throw new InvalidRequest([`not a member reference: ${reference}`]);
    }

    if (!View.MEMBER_PROPOSED_KINDS.some((k) => k === kind)) {
      throw new InvalidRequest(["a member takes new, changes or removed"]);
    }

    if (from !== undefined) {
      throw new InvalidRequest([
        `--from does not apply to a member: ${reference}`,
      ]);
    }

    return new ProposedChange({
      module: split.module,
      member: split.member,
      kind,
    });
  }

  private static kindOf(text: string): ProposedKind {
    const kind = View.PROPOSED_KINDS.find((entry) => entry === text);

    if (kind === undefined) {
      throw new InvalidRequest([
        `a proposed change is one of ${View.PROPOSED_KINDS.join(", ")}, not ${text}`,
      ]);
    }

    return kind;
  }

  get module(): string {
    return this.entry.module;
  }

  get member(): string | undefined {
    return this.entry.member;
  }
}
