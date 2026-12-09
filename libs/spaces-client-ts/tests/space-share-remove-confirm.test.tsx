import { afterEach, expect, test } from 'bun:test';
import { removeSpacePersonCopy } from '@libs/spaces-client-ts/remove-space-person-step';
import { SharingExample } from '@libs/spaces-client-ts/space-management.example';
import type { SpacePerson } from '@libs/spaces-client-ts/space-person-view';
import { AVERY, JORDAN } from '@libs/spaces-client-ts/spaces-story.example';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen, within } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

function SharingAsHost(): JSX.Element {
  const [removing, setRemoving] = createSignal<SpacePerson | null>(null);
  return (
    <>
      <SharingExample
        onClose={() => undefined}
        onCopyLink={() => Promise.resolve()}
        canManage
        peopleStatus="ready"
        people={[AVERY, JORDAN]}
        hostId={AVERY.id}
        viewerId={AVERY.id}
        onRemovePerson={(person) => setRemoving(person)}
      />
      <MutationModal
        visible={removing() !== null}
        stackId="remove-space-person"
        {...removeSpacePersonCopy({
          get name() {
            return removing()?.name ?? '';
          },
          onClose: () => setRemoving(null),
          operation: () => Promise.resolve(),
        })}
      />
    </>
  );
}

test('Remove asks in a dialog of its own over Share, and Cancel brings the list back', () => {
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SurfaceStackProvider>
          <SharingAsHost />
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  fireEvent.click(screen.getByTestId(Handles.spaceRemovePerson(JORDAN.id)));
  flush();

  const confirm = screen.getByRole('dialog', { name: 'Remove person?' });
  expect(within(confirm).getByTestId(Handles.spaceRemoveConfirm)).toBeDefined();
  expect(within(confirm).getByText(JORDAN.name)).toBeDefined();
  expect(screen.getAllByTestId(Handles.spaceShareClose)).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  flush();
  time.clock.advance(1000);
  flush();
  expect(screen.queryByRole('dialog', { name: 'Remove person?' })).toBeNull();
  expect(
    screen.getByRole('dialog', { name: 'People in this space' })
  ).toBeDefined();
  expect(
    screen.getByTestId(Handles.spaceRemovePerson(JORDAN.id))
  ).toBeDefined();
});
