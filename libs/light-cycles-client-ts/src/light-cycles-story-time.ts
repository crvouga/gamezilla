/**
 * The milliseconds an `advance-story-time` event carries. The caller checks
 * the value before using it.
 */
export function storyTimeDetail(event: Event): unknown {
  return 'detail' in event ? event.detail : undefined;
}
