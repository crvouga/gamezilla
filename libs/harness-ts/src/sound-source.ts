/** A workspace asset keeps its identity across file and Vite browser origins. */
export function soundSourceKey(source: string): string {
  try {
    const url = new URL(source);
    const asset = /\/((?:pkgs|libs|apps)\/[^/]+\/assets\/.+)$/.exec(
      url.pathname
    );
    return asset?.[1] ?? source;
  } catch {
    return source;
  }
}
