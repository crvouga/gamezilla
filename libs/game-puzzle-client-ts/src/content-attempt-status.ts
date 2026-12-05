import type { ContentAttemptStatus } from './puzzle-pack-stage-screen-view';

export type ContentAttemptAvailability = {
  readonly attemptOnDevice: boolean;
  readonly sourceOnDevice: boolean;
  readonly fetching: boolean;
  readonly online: boolean;
  readonly connectionInterrupted?: boolean | undefined;
};

export function contentAttemptStatus(
  availability: ContentAttemptAvailability
): ContentAttemptStatus {
  if (!availability.attemptOnDevice) {
    if (availability.fetching) return 'loading';
    if (!availability.online || availability.connectionInterrupted === true)
      return 'missing';
    return 'gone';
  }
  return availability.sourceOnDevice ? 'ready' : 'missing';
}
