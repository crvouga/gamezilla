import type { SonicLayer } from '@pkgs/sounds-shared-ts/sonic-identity';

const LAYER_BY_RECORDED_ID: Readonly<Record<string, SonicLayer>> = {
  'commerce.coins': 'feedback',
  'commerce.gems': 'feedback',
};

export function recordedLayerFor(id: string): SonicLayer {
  return LAYER_BY_RECORDED_ID[id] ?? 'play';
}
