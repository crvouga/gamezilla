import { describe, expect, test } from 'bun:test';
import { SYNTH_RECIPES } from '@pkgs/sounds-server-ts/synth/catalog';
import {
  gainToDecibels,
  peakOf,
  SAMPLE_RATE,
  windowedRms,
} from '@pkgs/sounds-server-ts/synth/dsp';
import { renderRecipe } from '@pkgs/sounds-server-ts/synth/kit';
import { bar, noteHz } from '@pkgs/sounds-server-ts/synth/voices';
import {
  SONIC_KEY,
  SONIC_LAYERS,
  SONIC_MASTER,
} from '@pkgs/sounds-shared-ts/sonic-identity';

const PLAIN = { detuneCents: 0, seedOffset: 0 } as const;

function dominantFrequency(samples: Float32Array): number {
  const window = samples.slice(0, Math.floor(SAMPLE_RATE * 0.12));
  let best = { hertz: 0, power: 0 };
  for (let hertz = 150; hertz <= 3000; hertz += 2) {
    const angular = (2 * Math.PI * hertz) / SAMPLE_RATE;
    let real = 0;
    let imaginary = 0;
    for (let index = 0; index < window.length; index += 1) {
      const value = window[index] ?? 0;
      real += value * Math.cos(angular * index);
      imaginary += value * Math.sin(angular * index);
    }
    const power = real * real + imaginary * imaginary;
    if (power > best.power) best = { hertz, power };
  }
  return best.hertz;
}

describe('synthesis', () => {
  test('rendering is deterministic', () => {
    const [first] = SYNTH_RECIPES;
    if (first === undefined) throw new Error('no recipes');
    expect(renderRecipe(first, PLAIN)).toEqual(renderRecipe(first, PLAIN));
  });

  test('a mallet tone sounds at the pitch it was asked for', () => {
    const tone = bar(
      {
        frequencyHz: noteHz('D5'),
        durationMs: 300,
        decayMs: 120,
        brightness: 0.8,
      },
      1
    );
    expect(Math.abs(dominantFrequency(tone) - noteHz('D5'))).toBeLessThan(4);
  });

  test('note names map to equal temperament', () => {
    expect(noteHz('A4')).toBe(440);
    expect(noteHz('A5')).toBeCloseTo(880, 6);
    expect(noteHz('D4')).toBeCloseTo(293.665, 2);
  });
});

describe('recipes', () => {
  test('every id is unique', () => {
    const ids = SYNTH_RECIPES.map((recipe) => recipe.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('every tonal voice stays in the key', () => {
    const allowed: readonly string[] = SONIC_KEY.notes;
    for (const recipe of SYNTH_RECIPES) {
      for (const part of recipe.parts) {
        if (!('note' in part.voice)) continue;
        const pitchClass = part.voice.note.replace(/\d$/, '');
        expect({ id: recipe.id, inKey: allowed.includes(pitchClass) }).toEqual({
          id: recipe.id,
          inKey: true,
        });
      }
    }
  });

  test('every render lands on its layer before encoding', () => {
    for (const recipe of SYNTH_RECIPES) {
      const spec = SONIC_LAYERS[recipe.layer];
      const samples = renderRecipe(recipe, PLAIN);
      const loudness = gainToDecibels(windowedRms(samples));
      const peak = gainToDecibels(peakOf(samples));
      expect({
        id: recipe.id,
        loudness: Math.abs(loudness - spec.loudnessDecibels) < 2,
        peak: peak <= SONIC_MASTER.peakCeilingDecibels,
        length: (samples.length * 1000) / SAMPLE_RATE <= spec.maxDurationMs,
      }).toEqual({ id: recipe.id, loudness: true, peak: true, length: true });
    }
  });
});
