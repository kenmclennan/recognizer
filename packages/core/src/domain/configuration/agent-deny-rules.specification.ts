import { RepositoryRoot } from "../shared/repository-root.value-object.js";

const BASE_RULES = [
  `Read(**/${RepositoryRoot.FOLDER}/**)`,
  `Edit(**/${RepositoryRoot.FOLDER}/**)`,
];

const CARVE_OUTS = [
  `Read(!**/${RepositoryRoot.FOLDER}/config.yaml)`,
  `Edit(!**/${RepositoryRoot.FOLDER}/config.yaml)`,
];

export const DENY_RULES = [...BASE_RULES, ...CARVE_OUTS];

export class AgentDenyRules {
  private constructor(
    private readonly base: readonly string[],
    private readonly carveOuts: readonly string[],
  ) {}

  static recognizer(): AgentDenyRules {
    return new AgentDenyRules(BASE_RULES, CARVE_OUTS);
  }

  isSatisfiedBy(present: string[]): boolean {
    return this.arranged(present).changes.length === 0;
  }

  arranged(present: string[]): { deny: string[]; changes: string[] } {
    const deny = [...present];
    const changes: string[] = [];

    for (const rule of this.base.filter((one) => !deny.includes(one))) {
      deny.push(rule);
      changes.push(`added deny rule ${rule}`);
    }

    for (const rule of this.carveOuts) {
      const at = deny.indexOf(rule);
      const lastBase = Math.max(...this.base.map((one) => deny.indexOf(one)));

      if (at === -1) {
        deny.push(rule);
        changes.push(`added deny rule ${rule}`);
      } else if (at < lastBase) {
        deny.splice(at, 1);
        deny.push(rule);
        changes.push(`moved deny rule ${rule}`);
      }
    }

    return { deny, changes };
  }
}
