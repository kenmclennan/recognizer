const IMPORTS =
  /import\s*\{[^}]*\bpoolTestOptions\b[^}]*\}\s*from\s*["'][^"']*pool-scale\.mjs["']/;
const CALLS = /\bpoolTestOptions\s*\(/;

export function findViolations({ configs }) {
  return configs
    .filter(({ source }) => !IMPORTS.test(source) || !CALLS.test(source))
    .map(({ file }) => `${file} does not import and call poolTestOptions`);
}
