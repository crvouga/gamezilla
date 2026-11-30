export function isAppTabActive(
  href: string,
  pathname: string,
  alsoActiveUnder: readonly string[] = []
): boolean {
  const under = (root: string): boolean =>
    pathname === root || pathname.startsWith(`${root}/`);
  if (alsoActiveUnder.some(under)) return true;
  if (href === '/') {
    return pathname === '/' || pathname === '';
  }
  return under(href);
}
