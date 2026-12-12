export function storyReducedMotion(globals: Record<string, unknown>): boolean {
  return globals['motion'] !== 'system';
}
