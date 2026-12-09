import { describe, expect, mock, test } from 'bun:test';
import {
  type SpaceGameFit,
  spaceGameFit,
  spaceGameFitDimmed,
} from '@pkgs/space-ui-client-ts/space-game-fit';
import { SpaceShell } from '@pkgs/space-ui-client-ts/space-shell';
import { fireEvent, screen } from '@solidjs/testing-library';
import { renderUi } from './render';

function hoistedTheHostFillsMissingSeatsWithBots() {
  expect(spaceGameFit({ counts: [4], bots: true }, 2, 'host')).toEqual({
    kind: 'bots',
    target: 4,
    bots: 2,
  });
  expect(spaceGameFitDimmed({ kind: 'bots', target: 4, bots: 2 })).toBe(false);
  expect(spaceGameFitDimmed({ kind: 'needs', target: 4 })).toBe(true);
  expect(spaceGameFitDimmed({ kind: 'tooMany', max: 2 })).toBe(false);
  expect(spaceGameFitDimmed({ kind: 'solo' })).toBe(false);
}

describe('spaceGameFit', () => {
  const cases: readonly [SpaceGameFit['kind'], SpaceGameFit][] = [
    ['fits', spaceGameFit({ counts: [2, 3, 4], bots: false }, 2, 'guest')],
    ['bots', spaceGameFit({ counts: [4], bots: true }, 2, 'host')],
    ['needs', spaceGameFit({ counts: [4], bots: true }, 2, 'guest')],
    ['solo', spaceGameFit({ counts: [1], bots: false }, 2, 'host')],
    ['tooMany', spaceGameFit({ counts: [2], bots: false }, 3, 'host')],
  ];
  test.each(cases)('%p', (kind, fit) => {
    expect(fit.kind).toBe(kind);
  });

  test(
    'the host fills missing seats with bots; only unplayable games dim',
    hoistedTheHostFillsMissingSeatsWithBots
  );
});

describe('SpaceShell', () => {
  test.each(['host', 'guest'] as const)(
    '%s sees one destructive action',
    (role) => {
      const leave = mock();
      const stop = mock();
      renderUi(() => (
        <SpaceShell
          role={role}
          spaceName="Game night"
          onBack={mock()}
          onMembers={mock()}
          onMinimize={mock()}
          onLeave={leave}
          onStop={role === 'host' ? stop : undefined}
        >
          <p>{'Board'}</p>
        </SpaceShell>
      ));
      const host = role === 'host';
      expect(
        screen.queryByRole('button', {
          name: host ? 'Leave space' : 'Stop space',
        })
      ).toBeNull();
      fireEvent.click(
        screen.getByRole('button', {
          name: host ? 'Stop space' : 'Leave space',
        })
      );
      expect(host ? stop : leave).toHaveBeenCalledTimes(1);
    }
  );
});
