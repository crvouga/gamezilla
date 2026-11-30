import type { Voice } from './tts-voice';

export const TTS_AUDIO_FORMATS = ['mp3', 'wav'] as const;
export type TtsAudioFormat = (typeof TTS_AUDIO_FORMATS)[number];

export type TtsSynthesizeRequest = {
  readonly text: string;
  readonly voice: Voice;
  readonly format: TtsAudioFormat;
};

export type TtsSynthesizeResponse = {
  readonly url: string;
  readonly hash: string;
  readonly contentType: string;
  readonly cached: boolean;
};

export function ttsContentTypeFor(format: TtsAudioFormat): string {
  if (format === 'mp3') return 'audio/mpeg';
  return 'audio/wav';
}
