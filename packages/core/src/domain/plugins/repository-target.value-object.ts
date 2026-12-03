import { ShellWord } from "./shell-word.value-object.js";

export class RepositoryTarget {
  constructor(
    readonly repository: string,
    readonly named: boolean,
  ) {}

  command(command: string): string {
    return this.named
      ? `${command} --repository ${new ShellWord(this.repository).quoted()}`
      : command;
  }
}
