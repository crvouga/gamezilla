import { decodeLightCyclesPosition } from '@libs/light-cycles-shared-ts/light-cycles-position';
import type { LightCyclesState } from '@libs/light-cycles-shared-ts/light-cycles-state';

export function decodeLightCycles(position: string): LightCyclesState | null {
  return decodeLightCyclesPosition(position);
}
