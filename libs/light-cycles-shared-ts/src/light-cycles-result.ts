import type { LightCyclesResult, LightCyclesState } from './light-cycles-state';

export function lightCyclesResult(
  state: LightCyclesState
): LightCyclesResult | null {
  return state.result;
}

export function lightCyclesPhase(
  state: LightCyclesState
): 'countdown' | 'running' | 'completed' {
  if (state.phase === 'round-over') return 'running';
  return state.phase;
}

export function lightCyclesRound(state: LightCyclesState): number {
  return state.round;
}

export function lightCyclesCheckpointKey(state: LightCyclesState): string {
  const result =
    state.result === null
      ? '-'
      : `${state.result.winner}:${state.result.reason}`;
  return `${state.round}|${state.scores.join(',')}|${result}`;
}
