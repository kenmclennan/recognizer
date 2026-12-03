import type { DoctorRead, SetupSurveyRead } from "../src/setup-port";

type Surveyed = Extract<SetupSurveyRead, { status: "ok" }>;

export class SetupRunFactory {
  private next = 0;

  run(): string {
    this.next += 1;

    return `u${this.next}`;
  }

  read(survey: Surveyed["survey"], doctor: DoctorRead): SetupSurveyRead {
    return { status: "ok", run: this.run(), survey, doctor };
  }
}
