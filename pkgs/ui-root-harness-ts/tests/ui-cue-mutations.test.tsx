import { describe, expect, test } from 'bun:test';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { FloatingActionButton } from '@pkgs/ui-root-client-ts/floating-action-button';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import { fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { flush, Show } from 'solid-js';
import { renderUi } from './render';

type Outcome = {
  readonly successCue?: UiCue;
  readonly errorCue?: UiCue;
};

function JoinButton(props: {
  readonly operation: () => Promise<void>;
  readonly outcome: Outcome;
  readonly floating: boolean;
}): JSX.Element {
  const mutation = useMutationButton({
    operation: () => props.operation(),
    labels: { idle: 'Join' },
    successHoldMs: 0,
    get successCue() {
      return props.outcome.successCue;
    },
    get errorCue() {
      return props.outcome.errorCue;
    },
  });
  return (
    <Show when={props.floating} fallback={<Button {...mutation.buttonProps} />}>
      <FloatingActionButton {...mutation.fabProps} />
    </Show>
  );
}

function mountJoin(
  operation: () => Promise<void>,
  outcome: Outcome = {},
  floating = false
) {
  const cues: UiCue[] = [];
  renderUi(() => (
    <UiCueProvider value={(cue) => cues.push(cue)}>
      <JoinButton operation={operation} outcome={outcome} floating={floating} />
    </UiCueProvider>
  ));
  return cues;
}

async function settle(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

describe('a mutation names its outcome, never a sound', () => {
  // regression: immediate-action-double-sound
  test('an immediate operation plays one sound for its outcome', async () => {
    const cues = mountJoin(() => Promise.resolve());
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await settle();
    expect(cues).toEqual(['success']);
  });

  test('a floating mutation button plays one sound for its outcome', async () => {
    const cues = mountJoin(() => Promise.resolve(), {}, true);
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await settle();
    expect(cues).toEqual(['success']);
  });

  test('a named moment replaces the generic success rather than adding to it', async () => {
    const cues = mountJoin(() => Promise.resolve(), {
      successCue: 'space-joined',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await settle();
    expect(cues).toEqual(['space-joined']);
  });

  test('a rejected operation plays error', async () => {
    const cues = mountJoin(() => Promise.reject(new Error('no')));
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await settle();
    expect(cues).toEqual(['error']);
  });

  test('a named moment replaces the generic error', async () => {
    const cues = mountJoin(() => Promise.reject(new Error('no')), {
      errorCue: 'warning',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await settle();
    expect(cues).toEqual(['warning']);
  });
});

test('a mutation modal opens, runs and finishes with cues from its lifecycle', async () => {
  const cues: UiCue[] = [];
  renderUi(() => (
    <UiCueProvider value={(cue) => cues.push(cue)}>
      <SurfaceStackProvider>
        <MutationModal
          visible
          onClose={() => {}}
          title="Stop space?"
          message="Everyone will leave."
          submitLabel="Stop space"
          variant="destructive"
          operation={() => Promise.resolve()}
          successTitle="Space stopped"
          successBody="Everyone is out."
          successCue="space-left"
        />
      </SurfaceStackProvider>
    </UiCueProvider>
  ));
  fireEvent.click(screen.getByRole('button', { name: 'Stop space' }));
  await settle();
  expect(cues).toEqual(['modal-open', 'space-left']);
});
