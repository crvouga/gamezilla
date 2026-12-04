export function storyTimeDetail(event: Event): unknown {
  return 'detail' in event ? event.detail : undefined;
}
