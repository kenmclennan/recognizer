export class Instant {
  private static readonly DAY_MS = 86_400_000;

  private constructor(private readonly epochMs: number) {}

  static at(epochMs: number): Instant {
    if (!Number.isFinite(epochMs)) {
      throw new RangeError("Invalid time value");
    }

    return new Instant(Math.trunc(epochMs));
  }

  iso(): string {
    const days = Math.floor(this.epochMs / Instant.DAY_MS);
    const inDay = this.epochMs - days * Instant.DAY_MS;
    const shifted = days + 719_468;
    const era = Math.floor(shifted / 146_097);
    const dayOfEra = shifted - era * 146_097;
    const yearOfEra = Math.floor(
      (dayOfEra -
        Math.floor(dayOfEra / 1_460) +
        Math.floor(dayOfEra / 36_524) -
        Math.floor(dayOfEra / 146_096)) /
        365,
    );
    const dayOfYear =
      dayOfEra -
      (365 * yearOfEra +
        Math.floor(yearOfEra / 4) -
        Math.floor(yearOfEra / 100));
    const monthIndex = Math.floor((5 * dayOfYear + 2) / 153);
    const day = dayOfYear - Math.floor((153 * monthIndex + 2) / 5) + 1;
    const month = monthIndex < 10 ? monthIndex + 3 : monthIndex - 9;
    const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);

    return `${this.year(year)}-${this.two(month)}-${this.two(day)}T${this.two(
      Math.floor(inDay / 3_600_000),
    )}:${this.two(Math.floor(inDay / 60_000) % 60)}:${this.two(
      Math.floor(inDay / 1_000) % 60,
    )}.${String(inDay % 1_000).padStart(3, "0")}Z`;
  }

  private two(value: number): string {
    return String(value).padStart(2, "0");
  }

  private year(value: number): string {
    if (value >= 0 && value <= 9_999) {
      return String(value).padStart(4, "0");
    }

    return `${value < 0 ? "-" : "+"}${String(Math.abs(value)).padStart(6, "0")}`;
  }
}
