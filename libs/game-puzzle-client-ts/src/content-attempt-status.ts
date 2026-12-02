import type { ContentAttemptStatus } from './puzzle-pack-stage-screen-view';

export type ContentAttemptAvailability = {
  readonly attemptOnDevice: boolean;
  readonly sourceOnDevice: boolean;
  readonly fetching: boolean;
  readonly online: boolean;
};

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
