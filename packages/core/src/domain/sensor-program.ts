export const SENSOR_PROGRAM_PREFIX = "recognizer-sense-";

export function sensorProgramName(name: string): string {
  return `${SENSOR_PROGRAM_PREFIX}${name}`;
}
