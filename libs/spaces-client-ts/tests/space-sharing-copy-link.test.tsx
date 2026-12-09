import { afterEach, expect, test } from 'bun:test';
import { SpaceSharingPanel } from '@libs/spaces-client-ts/space-sharing-panel';
import { AVERY, JORDAN } from '@libs/spaces-client-ts/spaces-story.example';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { ToastProvider } from '@pkgs/ui-root-client-ts/toaster';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { flush } from 'solid-js';

afterEach(cleanup);

async function copyLink(onCopyLink: () => Promise<void>): Promise<void> {
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SurfaceStackProvider>
          <ToastProvider>
            <SpaceSharingPanel
              onCopyLink={onCopyLink}
              canManage={false}
              peopleStatus="ready"
              people={[AVERY, JORDAN]}
              hostId={AVERY.id}
              viewerId={JORDAN.id}
              onRemovePerson={() => undefined}
            />
          </ToastProvider>
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  fireEvent.click(screen.getByTestId(Handles.spaceCopyLink));
  for (let turn = 0; turn < 5; turn++) await Promise.resolve();
  flush();
}

test('Copy link says it copied in a toast and the button keeps its label', async () => {
  await copyLink(() => Promise.resolve());
  expect(screen.getByTestId('toast').textContent).toContain('Link copied');
  expect(screen.getByTestId(Handles.spaceCopyLink).textContent).toContain(
    'Copy link'
  );
  expect(screen.queryByTestId('toast-retry')).toBeNull();
});

test('a link that could not be copied is a toast with a way to try again', async () => {
  await copyLink(() => Promise.reject(new Error('Clipboard access denied')));
  expect(screen.getByTestId('toast').textContent).toContain("Couldn't copy");
  expect(screen.getByTestId('toast-retry')).toBeTruthy();
  expect(screen.getByTestId(Handles.spaceCopyLink).textContent).toContain(
    'Copy link'
  );
});
