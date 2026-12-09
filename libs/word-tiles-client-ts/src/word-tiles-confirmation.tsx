import { t } from '@lingui/core/macro';
import { ConfirmationModal } from '@pkgs/ui-root-client-ts/confirmation-modal';
import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';
import { confirmMoves } from './word-tiles-preferences';

type Guarded = 'submit' | 'pass';

type Pending = { readonly id: Guarded; readonly run: () => void };

const ASKED: Record<string, readonly string[]> = {
  never: [],
  pass: ['pass'],
  all: ['submit', 'pass'],
};

export type MoveConfirmation = {
  readonly guard: (id: string, run: () => void) => () => void;
  readonly Dialog: () => JSX.Element;
};

function isGuarded(id: string): id is Guarded {
  return id === 'submit' || id === 'pass';
}

export function useMoveConfirmation(args: {
  readonly testId: () => string;
  readonly playSummary: () => string;
}): MoveConfirmation {
  const mode = confirmMoves.use();
  const [pending, setPending] = createSignal<Pending | null>(null);
  const answer = (play: boolean): void => {
    const asked = pending();
    setPending(null);
    if (play) asked?.run();
  };
  return {
    guard: (id, run) => () => {
      if (isGuarded(id) && ASKED[mode()]?.includes(id) === true)
        setPending({ id, run });
      else run();
    },
    Dialog: () => (
      <ConfirmationModal
        visible={pending() !== null}
        title={
          pending()?.id === 'pass' ? t`Pass your turn?` : t`Play this word?`
        }
        message={
          pending()?.id === 'pass'
            ? t`You score nothing and keep your tiles.`
            : args.playSummary()
        }
        confirmLabel={pending()?.id === 'pass' ? t`Pass` : t`Play word`}
        cancelLabel={t`Keep playing`}
        confirmDataSet={{ testid: `${args.testId()}-confirm-yes` }}
        cancelDataSet={{ testid: `${args.testId()}-confirm-no` }}
        onConfirm={() => {
          answer(true);
        }}
        onCancel={() => {
          answer(false);
        }}
      />
    ),
  };
}
