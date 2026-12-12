export type OpeningStagePorts = {
  readonly fetchAhead: (url: string) => void;
  readonly evaluate: (url: string) => Promise<unknown>;
  readonly nextFrame: () => Promise<void>;
};

export function openingStageUrls(document: Document): readonly string[] {
  const listed = document
    .querySelector('meta[name="opening-stages"]')
    ?.getAttribute('content');
  return listed?.split(' ').filter((url) => url !== '') ?? [];
}

/**
 * Evaluate the application's chunks in separate frames. Evaluated by one
 * import they block the main thread as a single task.
 */
export async function evaluateOpeningStages(
  urls: readonly string[],
  ports: OpeningStagePorts
): Promise<void> {
  for (const url of urls) ports.fetchAhead(url);
  for (const url of urls) {
    await ports.evaluate(url);
    await ports.nextFrame();
  }
}
