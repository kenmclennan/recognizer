export const REQUIRED_BUILDS: string[];
export function missingBuilds(
  root: string,
  exists?: (path: string) => boolean,
): string[];
export function ensureBuilt(
  root: string,
  build: () => void | Promise<void>,
): Promise<string[]>;
export const APP_REQUIRED_BUILDS: string[];
export const APP_BUILD_COMMAND: string;
export function requireBuilt(
  root: string,
  paths?: string[],
  command?: string,
  exists?: (path: string) => boolean,
): void;
