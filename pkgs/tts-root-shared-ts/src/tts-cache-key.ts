import type { TtsAudioFormat } from './tts-types';
import type { Voice, VoiceSettings } from './tts-voice';

export type TtsCacheKeyInput = {
  readonly providerId: string;
  readonly voice: Voice;
  readonly text: string;
  readonly format: TtsAudioFormat;
};

const HASH_HEX_LEN = 32;

function settingsKey(settings: VoiceSettings): string {
  return [
    settings.stability,
    settings.similarityBoost,
    settings.style,
    settings.speed,
    settings.speakerBoost,
  ].join('/');
}

function canonicalJson(input: TtsCacheKeyInput): string {
  const ordered = {
    format: input.format,
    providerId: input.providerId,
    text: input.text,
    voiceModel: input.voice.model,
    voiceName: input.voice.name,
    voiceProvider: input.voice.provider,
    voiceSettings: settingsKey(input.voice.settings),
    voiceVoiceId: input.voice.voiceId,
  };
  return JSON.stringify(ordered);
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

export async function ttsCacheKey(input: TtsCacheKeyInput): Promise<string> {
  const canonical = canonicalJson(input);
  const encoded = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const hex = bytesToHex(new Uint8Array(digest));
  return hex.slice(0, HASH_HEX_LEN);
}
