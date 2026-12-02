import type { ContentAttemptStatus } from './puzzle-pack-stage-screen-view';

export type ContentAttemptAvailability = {
  readonly attemptOnDevice: boolean;
  readonly sourceOnDevice: boolean;
  readonly fetching: boolean;
  readonly online: boolean;
};

/**
 * What the attempt screen says when its attempt or puzzle is not on this
 * device: still arriving, not yet here (offline, so it may simply not have
 * been downloaded), or gone.
 */
export function contentAttemptStatus(
  availability: ContentAttemptAvailability
): ContentAttemptStatus {
  if (!availability.attemptOnDevice)
    return availability.fetching
      ? 'loading'
      : availability.online
        ? 'gone'
        : 'missing';
  return availability.sourceOnDevice ? 'ready' : 'missing';
}
