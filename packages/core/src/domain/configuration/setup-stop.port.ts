export interface SetupStop {
  requested(): boolean;
  onRequest(handler: () => void): void;
  settled(): void;
}

export class NoStop implements SetupStop {
  requested(): boolean {
    return false;
  }

  onRequest(): void {}

  settled(): void {}
}
