export function localLink(href: string, webOrigin: string): string | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.origin !== webOrigin || url.username || url.password) return null;
  const route = url.pathname;
  if (route !== '/sso-callback' && !/^\/chess\/puzzle\/[^/]+$/.test(route))
    return null;
  return route + url.search + url.hash;
}
