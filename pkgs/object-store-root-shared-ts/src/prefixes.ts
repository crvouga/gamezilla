export const ObjectStorePrefix = {
  ttsAudio: 'tts-audio/',
  productHarnessSnapshots: 'product-harness-snapshots/',
} as const;

function withoutTrailingSlashes(text: string): string {
  for (let end = text.length; end > 0; end -= 1) {
    if (text[end - 1] !== '/') return text.slice(0, end);
  }
  return '';
}

export function normalizeObjectStoreRootPrefix(
  namespace: string
): `${string}/` {
  const trimmed = withoutTrailingSlashes(namespace.trim());
  if (trimmed.length === 0) {
    throw new Error('Object store root namespace must be non-empty');
  }
  return `${trimmed}/`;
}
