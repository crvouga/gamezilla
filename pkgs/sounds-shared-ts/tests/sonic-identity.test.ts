import { describe, expect, test } from 'bun:test';
import { soundManifest } from '@pkgs/sounds-shared-ts/manifest';
import {
  isSonicLayer,
  SONIC_LAYER_NAMES,
  SONIC_LAYERS,
  SONIC_MASTER,
} from '@pkgs/sounds-shared-ts/sonic-identity';

describe('sonic identity: mastering', () => {
  test('every sound belongs to a named layer', () => {
    for (const entry of soundManifest) {
      expect({ id: entry.id, named: isSonicLayer(entry.layer) }).toEqual({
        id: entry.id,
        named: true,
      });
    }
  });

  test('no sound outlasts its layer', () => {
    for (const entry of soundManifest) {
      const limit = SONIC_LAYERS[entry.layer].maxDurationMs;
      expect({ id: entry.id, tooLong: entry.durationMs > limit }).toEqual({
        id: entry.id,
        tooLong: false,
      });
    }
  });

  test('every sound sits at its layer loudness', () => {
    for (const entry of soundManifest) {
      const target = SONIC_LAYERS[entry.layer].loudnessDecibels;
      const offset = Math.abs(entry.loudnessDecibels - target);
      expect({
        id: entry.id,
        withinTolerance: offset <= SONIC_MASTER.loudnessToleranceDecibels,
      }).toEqual({ id: entry.id, withinTolerance: true });
    }
  });

  test('no sound peaks above the ceiling', () => {
    for (const entry of soundManifest) {
      expect({
        id: entry.id,
        clips: entry.peakDecibels > SONIC_MASTER.peakCeilingDecibels,
      }).toEqual({ id: entry.id, clips: false });
    }
  });

  test('routine touches, controls, and game moves sit well below warnings and celebrations', () => {
    const routineLayers = ['touch', 'control', 'play'] as const;
    for (const layer of routineLayers) {
      expect(SONIC_LAYERS[layer].loudnessDecibels).toBeLessThanOrEqual(
        SONIC_LAYERS.feedback.loudnessDecibels - 6
      );
      expect(SONIC_LAYERS[layer].loudnessDecibels).toBeLessThanOrEqual(
        SONIC_LAYERS.reward.loudnessDecibels - 11
      );
    }
  });
});

describe('sonic identity: provenance', () => {
  test('every sound plays at the level it was mastered to', () => {
    for (const entry of soundManifest) {
      expect({ id: entry.id, volume: entry.volume }).toEqual({
        id: entry.id,
        volume: 1,
      });
    }
  });

  test('every layer has at least one sound', () => {
    for (const layer of SONIC_LAYER_NAMES) {
      const members = soundManifest.filter((entry) => entry.layer === layer);
      expect({ layer, populated: members.length > 0 }).toEqual({
        layer,
        populated: true,
      });
    }
  });

  test('every sound is original or released for unrestricted reuse', () => {
    for (const entry of soundManifest) {
      expect({ id: entry.id, license: entry.license }).toEqual({
        id: entry.id,
        license: 'CC0-1.0',
      });
    }
  });
});
