export type SampleCommit =
  | { readonly made: true; readonly commit: string }
  | { readonly made: false; readonly failedStep: string };

export interface SampleRepositories {
  head(repository: string): string | null;
  commitSample(repository: string): SampleCommit;
}
