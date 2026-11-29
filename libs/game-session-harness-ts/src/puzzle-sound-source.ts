/** A workspace asset keeps its identity across file and Vite browser origins. */
export function puzzleSoundSourceKey(source: string): string {
  try {
    const url = new URL(source);
    const asset = url.pathname.match(
      /\/((?:pkgs|libs|apps)\/[^/]+\/assets\/.+)$/
    );
    return asset?.[1] ?? source;
  } catch {
    return source;
  }
}
