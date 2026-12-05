export interface PushReviewInput {
  head: string | null;
  lastSha?: string;
  remoteChangedPaths?: string[];
  existingPaths: string[];
  touchedPaths: string[];
}

export interface PushReview {
  paths: string[];
  baselineUnknown: boolean;
  comparisonUnavailable: boolean;
}

export function pushReviewFor(input: PushReviewInput): PushReview | null {
  const branchAdvanced = !!input.head && (!input.lastSha || input.head !== input.lastSha);
  if (!branchAdvanced) return null;
  const baselineUnknown = !input.lastSha;
  const comparisonUnavailable = !!input.lastSha && input.remoteChangedPaths === undefined;
  const candidates = baselineUnknown ? input.existingPaths : comparisonUnavailable
    ? input.touchedPaths
    : input.touchedPaths.filter((path) => input.remoteChangedPaths!.includes(path));
  const paths = [...new Set(candidates)].sort();
  return paths.length ? { paths, baselineUnknown, comparisonUnavailable } : null;
}
