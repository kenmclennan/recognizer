export type FunctionKey = readonly [string, string, number];

export class FunctionIdentities {
  constructor(readonly keys: readonly FunctionKey[]) {}

  all(): string[] {
    const counts = new Map<string, number>();

    for (const [module, qualified] of this.keys) {
      const key = JSON.stringify([module, qualified]);

      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    return this.keys.map(([module, qualified, startLine]) => {
      const identity = `${module}::${qualified}`;

      return (counts.get(JSON.stringify([module, qualified])) ?? 0) > 1
        ? `${identity}@${startLine}`
        : identity;
    });
  }
}
