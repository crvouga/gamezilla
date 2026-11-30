import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { ttsCacheKey } from '@pkgs/tts-root-shared-ts/tts-cache-key';
import type {
  TtsProvider,
  TtsSynthesizeInput,
} from '@pkgs/tts-root-shared-ts/tts-provider';
import type { TtsAudioFormat } from '@pkgs/tts-root-shared-ts/tts-types';
import { ttsContentTypeFor } from '@pkgs/tts-root-shared-ts/tts-types';

export function ttsObjectKey(
  providerId: string,
  hash: string,
  format: TtsAudioFormat
): string {
  return `${providerId}/${hash}.${format}`;
}

export type TtsSynthesizeResult = {
  readonly hash: string;
  readonly key: string;
  readonly contentType: string;
  readonly cached: boolean;
};

export type SynthesizeWithCacheDeps = {
  readonly provider: TtsProvider;
  readonly objectStore: ObjectStore;
};

export async function synthesizeWithCache(
  deps: SynthesizeWithCacheDeps,
  input: TtsSynthesizeInput
): Promise<TtsSynthesizeResult> {
  const hash = await ttsCacheKey({
    providerId: deps.provider.id,
    voice: input.voice,
    text: input.text,
    format: input.format,
  });
  const key = ttsObjectKey(deps.provider.id, hash, input.format);

  if (await deps.objectStore.head(key)) {
    return {
      hash,
      key,
      contentType: ttsContentTypeFor(input.format),
      cached: true,
    };
  }

  const out = await deps.provider.synthesize(input);
  await deps.objectStore.put(key, out.bytes, out.contentType);
  return {
    hash,
    key,
    contentType: out.contentType,
    cached: false,
  };
}
