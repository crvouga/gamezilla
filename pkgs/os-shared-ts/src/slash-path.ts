export function slashPath(path: string): string {
  return path.replaceAll('\\', '/');
}

export function lastSegment(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
