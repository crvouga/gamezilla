export function isLiveObjectiveSource(text: string): boolean {
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.length === 0) continue;
    return line === '# live';
  }
  return false;
}
