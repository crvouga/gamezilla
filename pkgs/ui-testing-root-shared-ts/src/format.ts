export function formatTestId(testId: string): string {
  return `testId("${testId}")`;
}

export function formatTestIdPath(path: readonly string[]): string {
  if (path.length === 0) return 'testId(<empty>)';
  return path.map(formatTestId).join(' >> ');
}
