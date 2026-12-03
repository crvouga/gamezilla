import type { ContentAttemptStatus } from './puzzle-pack-stage-screen-view';

export type ContentAttemptAvailability = {
  readonly attemptOnDevice: boolean;
  readonly sourceOnDevice: boolean;
  readonly fetching: boolean;
  readonly online: boolean;
  /**
   * A request just missed while the device is still online. The attempt was
   * not removed and does not belong to someone else.
   */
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
