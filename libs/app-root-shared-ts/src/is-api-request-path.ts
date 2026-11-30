export function isApiRequestPath(pathname: string): boolean {
  return pathname.startsWith('/api/');
}
