export type EditorPort = {
  openFile(relative: string, line?: number): Promise<void>;
  openFolder(): Promise<void>;
};

export class InertEditor implements EditorPort {
  async openFile(): Promise<void> {}

  async openFolder(): Promise<void> {}
}
