const NOTIFICATION_SHAPED_SEGMENT =
  /^(callbacks?|webhooks?|hooks?|ipn|notify|return)$/i;

export function isNotificationShapedPath(path: string): boolean {
  return path
    .split('/')
    .some((segment) => NOTIFICATION_SHAPED_SEGMENT.test(segment));
}
