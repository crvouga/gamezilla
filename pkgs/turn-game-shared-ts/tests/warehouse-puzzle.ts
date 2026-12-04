import type {
  PuzzleChange,
  PuzzleContent,
  PuzzleValidation,
} from '@pkgs/turn-game-shared-ts/puzzle-content';

function position(
  state: string
): { readonly person: number; readonly box: number } | null {
  if (!/^[0-4],[0-4]$/.test(state)) return null;
  const [person, box] = state.split(',').map(Number);
  if (person === undefined || box === undefined || person === box) return null;
  return { person, box };
}

const invalid: PuzzleValidation & { readonly valid: false } = {
  valid: false,
  issues: [
    {
      code: 'invalid',
      message: 'Choose the corridor and a position on its floor.',
    },
  ],
};

function movement(action: string): -1 | 1 | null {
  if (action === 'left') return -1;
  if (action === 'right') return 1;
  return null;
}

function isOutside(cell: number): boolean {
  return cell < 0 || cell > 4;
}

function apply(
  definition: string,
  state: string,
  action: string
): PuzzleChange {
  const current = position(state);
  const delta = movement(action);
  if (definition !== 'corridor' || current === null || delta === null)
    return { accepted: false, issues: invalid.issues };
  const person = current.person + delta;
  const box = person === current.box ? current.box + delta : current.box;
  if (isOutside(person) || isOutside(box))
    return {
      accepted: false,
      issues: [{ code: 'wall', message: 'A wall blocks the move.' }],
    };
  return { accepted: true, state: `${person},${box}` };
}

export const warehousePuzzleContent: PuzzleContent = {
  rulesVersion: 1,
  history: 'snapshots',
  rules: {
    validateDefinition: (definition) =>
      definition === 'corridor' ? { valid: true } : invalid,
    initial: (definition) =>
      definition === 'corridor'
        ? { accepted: true, state: '0,1' }
        : { accepted: false, issues: invalid.issues },
    validateState: (definition, state) =>
      definition === 'corridor' && position(state) !== null
        ? { valid: true }
        : invalid,
    apply,
    complete: (definition, state) =>
      definition === 'corridor' && position(state)?.box === 3,
  },
  statistics: (_definition, state) => ({
    boxOnGoal: position(state)?.box === 3,
  }),
};
