import { expect, test } from 'bun:test';
import { createClient } from '@libs/app-root-client-ts/create-client';
import { APP_SUB_CLIENTS } from '@libs/runtime-client-ts/app-sub-clients';
import { APP } from '@libs/runtime-shared-ts/app-subs';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { memoryHistory } from '@solidjs/router';
import { fireEvent, render, screen, waitFor } from '@solidjs/testing-library';
import type { HarnessClientEnv } from './harness-client-env';
import { harnessClientEnv } from './harness-client-env';
import { hostedSpaceFixture } from './hosted-space-fixture';

const modals = () => screen.queryAllByTestId(Handles.spacesHostingLimit);

async function bootHostedSpaces(recovered: boolean) {
  const harness = await harnessClientEnv({ seed: 38 });
  const client = createClient(harness.env, {
    subs: [hostedSpaceFixture(recovered), ...APP_SUB_CLIENTS],
    loadApp: () => Promise.resolve(APP),
  });
  const history = memoryHistory();
  const view = render(() => <client.App embedded history={history} />);
  return { harness, client, history, view };
}

async function expectHostingOneSpace(): Promise<void> {
  await waitFor(() =>
    expect(screen.getByTestId(Handles.spacesHostingCount)).toHaveTextContent(
      'Hosting 1 space'
    )
  );
}

async function dismissInvitation(harness: HarnessClientEnv): Promise<void> {
  fireEvent.click(screen.getByTestId(`${Handles.spacesHostingLimit}-dismiss`));
  await harness.session.waitForIdle();
  await waitFor(() => expect(modals()).toHaveLength(0));
}

async function clickCreateSpace(harness: HarnessClientEnv): Promise<void> {
  fireEvent.click(screen.getByTestId(Handles.spaceCreate));
  await harness.session.waitForIdle();
  await waitFor(() => expect(modals()).toHaveLength(1));
}

function expectInvitationDetails(): void {
  expect(screen.getByTestId(Handles.spacesHostingLimit)).toHaveAttribute(
    'data-component',
    'DenialModal'
  );
  expect(screen.getAllByRole('button', { name: 'See plans' })).toHaveLength(1);
}

async function expectRouteShows(screenId: string): Promise<void> {
  await waitFor(() =>
    expect(document.querySelector(`[data-screen="${screenId}"]`)).not.toBeNull()
  );
}

// regression: duplicate-hosting-limit-invitations
test.each([false, true])(
  'New space opens one invitation modal per attempt, and closing it keeps it closed (recovered: %s)',
  async (recovered) => {
    const { harness, client, history, view } =
      await bootHostedSpaces(recovered);
    try {
      await harness.session.advanceTime(1_000);
      await harness.session.waitForIdle();
      await expectHostingOneSpace();
      await waitFor(() => expect(modals()).toHaveLength(recovered ? 1 : 0));
      if (recovered) {
        await dismissInvitation(harness);
        await harness.session.advanceTime(1_000);
        await harness.session.waitForIdle();
        expect(modals()).toHaveLength(0);
      }

      for (let attempt = 0; attempt < 3; attempt++) {
        await clickCreateSpace(harness);
        expectInvitationDetails();
        expect(
          screen.getByTestId(Handles.spacesHostingCount)
        ).toHaveTextContent('Hosting 1 space');
        await dismissInvitation(harness);
      }

      await clickCreateSpace(harness);
      fireEvent.click(
        screen.getByTestId(`${Handles.spacesHostingLimit}-action`)
      );
      await expectRouteShows('billing');
      expect(modals()).toHaveLength(0);
      history.set({ value: '/more' });
      await expectRouteShows('more');
      history.set({ value: '/' });
      await harness.session.waitForIdle();
      await expectHostingOneSpace();
      expect(modals()).toHaveLength(0);
    } finally {
      view.unmount();
      await client.close();
      await harness.dispose();
    }
  },
  30_000
);
