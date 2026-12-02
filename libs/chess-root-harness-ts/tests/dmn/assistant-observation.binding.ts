import type { ObservationFacts } from '@libs/chess-puzzle-shared-ts/observation-policy';
import { chooseObservation } from '@libs/chess-puzzle-shared-ts/observation-policy';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';

const STATUSES: readonly ObservationFacts['status'][] = [
  'solving',
  'wrong',
  'solved',
  'revealed',
  'skipped',
  'unavailable',
];

// chooseObservation treats every state outside its table exactly like 'wrong',
// so an unrecognised state reads as 'wrong' here without changing the result.
function statusOf(text: unknown): ObservationFacts['status'] {
  return STATUSES.find((status) => status === text) ?? 'wrong';
}

bindDecisions({
  spec: 'assistant-observation',
  layers: {
    'semantic observation': {
      decide: (input) => ({
        observation: chooseObservation({
          status: statusOf(input['puzzle state']),
          check: input['king is in check'] === 'yes',
          mate: input['checkmate is available'] === 'yes',
          hanging: input['a hanging piece is established'] === 'yes',
          fork: input['a knight fork is established'] === 'yes',
        }),
      }),
    },
  },
});
