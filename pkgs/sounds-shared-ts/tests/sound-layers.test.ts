import { describe, expect, test } from 'bun:test';
import { soundManifest } from '@pkgs/sounds-shared-ts/manifest';
import { getSoundLayer } from '@pkgs/sounds-shared-ts/sound-layers';

describe('sound layers', () => {
  // regression: sound-manifest-in-startup-chunk
  test('the layer table matches every manifest entry', () => {
    for (const entry of soundManifest) {
      expect({ id: entry.id, layer: getSoundLayer(entry.id) }).toEqual({
        id: entry.id,
        layer: entry.layer,
      });
    }
  });

  test('an unknown sound has no layer', () => {
    expect(getSoundLayer('not.a.sound')).toBeUndefined();
  });
});
