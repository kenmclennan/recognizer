import type { ProcessStart, ProcessStarts } from "@recognizer/core";
import type { Io } from "../../cli.js";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function epochOfLstart(text: string): number | null {
  const words = text.split(/\s+/).filter((word) => word !== "");

  if (words.length !== 5) {
    return null;
  }

  const [, second, third, clock, year] = words as [
    string,
    string,
    string,
    string,
    string,
  ];
  const [monthWord, dayWord] = MONTHS.includes(second)
    ? [second, third]
    : [third, second];
  const month = MONTHS.indexOf(monthWord);
  const day = Number(dayWord);
  const parts = clock.split(":").map(Number);

  if (
    month === -1 ||
    !Number.isInteger(day) ||
    !/^\d+$/.test(year) ||
    parts.length !== 3 ||
    parts.some((part) => !Number.isInteger(part))
  ) {
    return null;
  }

  return (
    Date.UTC(
      Number(year),
      month,
      day,
      parts[0] as number,
      parts[1] as number,
      parts[2] as number,
    ) / 1000
  );
}

export class ProcessStartsAdapter implements ProcessStarts {
  constructor(private readonly io: Io) {}

  startOf(pid: number): ProcessStart {
    if (!this.io.pidAlive(pid)) {
      return { kind: "gone" };
    }

    const result = this.io.run("env", [
      "TZ=UTC",
      "ps",
      "-o",
      "lstart=",
      "-p",
      String(pid),
    ]);

    if (!result.started || result.status !== 0) {
      return { kind: "unknown" };
    }

    const epoch = epochOfLstart(result.stdout.trim());

    return epoch === null
      ? { kind: "unknown" }
      : { kind: "started", atMs: epoch * 1000 };
  }
}
