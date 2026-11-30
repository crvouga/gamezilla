import type { TtsAudioFormat } from './tts-types';
import type { Voice } from './tts-voice';

export interface TtsSynthesizeInput {
  readonly text: string;
  readonly voice: Voice;
  readonly format: TtsAudioFormat;
}

export interface TtsSynthesizeOutput {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

export interface TtsProvider {
  readonly id: string;
  synthesize(input: TtsSynthesizeInput): Promise<TtsSynthesizeOutput>;
}

export class TtsProviderError extends Error {
  readonly __ttsProviderError = true as const;

  constructor(
    message: string,
    readonly providerId: string,
    readonly status?: number
  ) {
    super(message);
    this.name = 'TtsProviderError';
  }
}

export function isTtsProviderError(value: unknown): value is TtsProviderError {
  return (
    value !== null && typeof value === 'object' && '__ttsProviderError' in value
  );
}
