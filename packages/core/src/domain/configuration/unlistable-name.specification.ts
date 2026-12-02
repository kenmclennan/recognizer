export class UnlistableName {
  isSatisfiedBy(name: string): boolean {
    return name.includes(".") || name === "";
  }
}
