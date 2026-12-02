import type { RepositoryRoot } from "./repository-root.value-object.js";

export interface RepositoryListingRequest {
  readonly excludeOwnState: boolean;
  readonly onlyPresent: boolean;
  readonly fallback: "walk" | "none";
}

export type RepositoryListing =
  | { readonly from: "git" | "walk"; readonly paths: string[] }
  | { readonly from: "none"; readonly warning: string | null };

export interface RepositoryFiles {
  list(
    root: RepositoryRoot,
    request: RepositoryListingRequest,
  ): RepositoryListing;
}

export const SOURCE_LISTING: RepositoryListingRequest = {
  excludeOwnState: true,
  onlyPresent: false,
  fallback: "walk",
};

export const SETUP_LISTING: RepositoryListingRequest = {
  excludeOwnState: false,
  onlyPresent: true,
  fallback: "walk",
};

export const BASELINE_LISTING: RepositoryListingRequest = {
  excludeOwnState: false,
  onlyPresent: false,
  fallback: "none",
};

export const DETECTION_LISTING: RepositoryListingRequest = {
  excludeOwnState: false,
  onlyPresent: false,
  fallback: "none",
};
