/** @jsxImportSource @solidjs/web */
/**
 * The sign-in dialog after a slow return from the provider: once the person
 * is signed in it keeps saying so until they dismiss it.
 */
import { afterEach, expect, test } from 'bun:test';
import { SignInModal } from '@libs/auth-client-ts/sign-in-modal';
import { useSignInPending } from '@libs/auth-client-ts/sign-in-pending';
import { SESSION_TOKEN_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';
import { signInReturnFixture } from './sign-in-lifecycle-fixture';

afterEach(cleanup);

/** The dialog as the app mounts it: shown while open or while pending. */
function ReturnedDialog(props: {
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const pending = useSignInPending();
  const resumePending = () =>
    pending.isHydrated() && pending.pending() !== null;
  return (
    <SignInModal
      visible={props.open || resumePending()}
      onClose={props.onClose}
      resumePending={resumePending()}
      providers={['google']}
      signInUnavailableReason={null}
      onSignIn={() => Promise.resolve()}
      onCreateSeparate={() => Promise.resolve()}
    />
  );
}

async function returnSlowlyAndSignIn(openedByPerson: boolean) {
  const world = await signInReturnFixture({ returnedAfterMs: 40_000 });
  const [open, setOpen] = createSignal(openedByPerson);
  const Providers = (props: { children: JSX.Element }) => (
    <world.Providers>{props.children}</world.Providers>
  );
  renderWithI18n(() => (
    <Providers>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SurfaceStackProvider>
          <ReturnedDialog open={open()} onClose={() => setOpen(false)} />
        </SurfaceStackProvider>
      </ThemeProvider>
    </Providers>
  ));
  world.publish({ isHydrated: true, session: null, error: null });
  flush();
  world.time.clock.advance(2_000);
  await world.store.write(SESSION_TOKEN_KEY, 'ready-alice-session');
  flush();
  return world;
}

/** A boolean, so a failure names the outcome instead of printing the page. */
function shows(testId: string): boolean {
  return screen.queryByTestId(testId) !== null;
}

// regression: sign-in-success-then-timed-out
test.each([
  ['the person opened', true],
  ['only the pending sign-in holds open', false],
] as const)(
  'a dialog %s keeps saying Signed in after a slow return until dismissed',
  async (_name, openedByPerson) => {
    const world = await returnSlowlyAndSignIn(openedByPerson);
    expect(shows(Handles.authSignedInDone)).toBe(true);
    world.time.clock.advance(60_000);
    expect(shows(Handles.authSignInFailed)).toBe(false);
    expect(shows(Handles.authSignedInDone)).toBe(true);
    fireEvent.click(screen.getByTestId(Handles.authSignedInDone));
    world.time.clock.advance(1_000);
    expect(shows(Handles.authSignedInDone)).toBe(false);
    expect(shows(Handles.authSignInFailed)).toBe(false);
  }
);
