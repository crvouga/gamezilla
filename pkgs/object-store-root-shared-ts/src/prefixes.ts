export const ObjectStorePrefix = {
  ttsAudio: 'tts-audio/',
  productHarnessSnapshots: 'product-harness-snapshots/',
} as const;

export function normalizeObjectStoreRootPrefix(
  namespace: string
): `${string}/` {
  const spaced = namespace.trim();
  let end = spaced.length;
  while (end > 0 && spaced[end - 1] === '/') end -= 1;
  const trimmed = spaced.slice(0, end);
  if (trimmed.length === 0) {
    throw new Error('Object store root namespace must be non-empty');
  }
  return `${trimmed}/`;
}
