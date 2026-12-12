import { describe, expect, test } from 'bun:test';
import type { TtsCacheKeyInput } from '@pkgs/tts-root-shared-ts/tts-cache-key';
import { ttsCacheKey } from '@pkgs/tts-root-shared-ts/tts-cache-key';
import { VOICES, Voices } from '@pkgs/tts-root-shared-ts/tts-voice';

const baseInput: TtsCacheKeyInput = {
  providerId: 'elevenlabs',
  voice: Voices.Rachel,
  text: 'Hello world',
  format: 'mp3',
};

describe('ttsCacheKey', () => {
  test('produces a 32-char lowercase hex string', async () => {
    const key = await ttsCacheKey(baseInput);
    expect(key).toMatch(/^[0-9a-f]{32}$/);
  });

  test('same input → same key', async () => {
    const a = await ttsCacheKey(baseInput);
    const b = await ttsCacheKey(baseInput);
    expect(a).toBe(b);
  });

  test('field ordering does not matter (canonicalised)', async () => {
    const a = await ttsCacheKey({
      providerId: 'p',
      voice: Voices.David,
      text: 't',
      format: 'mp3',
    });
    const b = await ttsCacheKey({
      format: 'mp3',
      text: 't',
      voice: Voices.David,
      providerId: 'p',
    });
    expect(a).toBe(b);
  });

  test('different text → different key', async () => {
    const a = await ttsCacheKey(baseInput);
    const b = await ttsCacheKey({ ...baseInput, text: 'Goodbye world' });
    expect(a).not.toBe(b);
  });

  test('different providerId → different key (no cross-provider collisions)', async () => {
    const a = await ttsCacheKey(baseInput);
    const b = await ttsCacheKey({ ...baseInput, providerId: 'other-provider' });
    expect(a).not.toBe(b);
  });

  test('different voice variant → different key', async () => {
    const a = await ttsCacheKey({ ...baseInput, voice: Voices.Rachel });
    const b = await ttsCacheKey({ ...baseInput, voice: Voices.David });
    expect(a).not.toBe(b);
  });

  test('different format → different key', async () => {
    const a = await ttsCacheKey(baseInput);
    const b = await ttsCacheKey({ ...baseInput, format: 'wav' });
    expect(a).not.toBe(b);
  });

  test('tuning a voice → different key', async () => {
    const a = await ttsCacheKey({ ...baseInput, voice: Voices.Coach });
    const b = await ttsCacheKey({
      ...baseInput,
      voice: {
        ...Voices.Coach,
        settings: { ...Voices.Coach.settings, stability: 0.9 },
      },
    });
    expect(a).not.toBe(b);
  });
});

test('no two catalog voices share a speaker', () => {
  const ids = VOICES.map((voice) => voice.voiceId);
  expect(new Set(ids).size).toBe(ids.length);
});
