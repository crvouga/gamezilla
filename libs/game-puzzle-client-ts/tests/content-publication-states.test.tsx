import { afterEach, expect, test } from 'bun:test';
import type { ContentPublicationCopyState } from '@libs/puzzle-publication-client-ts/content-publication-copy-state';
import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { builder, mount, publication } from './content-publication-fixtures';

afterEach(cleanup);

// regression: publication-current-copy-status-ambiguous
test('pending becomes an edition then an edited draft without duplicate publication leads', () => {
  const [state, setState] = createSignal<ContentPublicationCopyState>({
    kind: 'pending',
    connection: 'online',
  });
  mount(() =>
    publication({
      validation: 'valid',
      proven: true,
      published: true,
      get copyState() {
        return state();
      },
      get pending() {
        return state().kind === 'pending' ? 'online' : null;
      },
    })
  );
  expect(screen.getByTestId('content-publish')).toHaveTextContent(
    'Retry sending'
  );
  expect(screen.getAllByTestId('content-publication-status')).toHaveLength(1);
  expect(
    screen.getAllByText('Awaiting confirmation', { exact: true })
  ).toHaveLength(1);
  expect(screen.getByTestId('content-publication-status')).toHaveTextContent(
    'Awaiting confirmation'
  );
  expect(
    screen.queryByText('Ready: publish to share it with everyone who plays.')
  ).toBeNull();
  setState({ kind: 'edition', current: true });
  flush();
  expect(screen.getByTestId('content-publish')).toHaveTextContent(
    'Publish again'
  );
  expect(screen.getAllByTestId('content-view-publication')).toHaveLength(1);
  expect(screen.getAllByTestId('content-publication-status')).toHaveLength(1);
  expect(screen.getAllByText('Published', { exact: true })).toHaveLength(1);
  expect(screen.getByTestId('content-publication-status')).toHaveTextContent(
    'Published'
  );
  setState({ kind: 'draft' });
  flush();
  expect(screen.getByTestId('content-publish')).toHaveTextContent('Publish');
  expect(screen.getAllByTestId('content-view-publication')).toHaveLength(1);
});

test('a newer draft keeps Publish while an earlier publication waits', () => {
  // regression: publication-current-copy-status-ambiguous
  mount(() =>
    publication({
      validation: 'valid',
      proven: true,
      copyState: { kind: 'draft' },
      pending: 'offline',
      published: true,
    })
  );
  expect(screen.getByTestId('content-publish')).toHaveTextContent('Publish');
  expect(screen.getByTestId('content-publish')).toBeEnabled();
  expect(screen.getByTestId('content-publication-pending')).toHaveTextContent(
    'waits for your connection'
  );
  expect(screen.getByTestId('content-view-publication')).toBeInTheDocument();
});

test('receipt hydration is explicit and does not announce optimistic publication as complete', () => {
  // regression: publication-current-copy-status-ambiguous
  const [state, setState] = createSignal<ContentPublicationCopyState>({
    kind: 'reading',
  });
  mount(() =>
    publication({
      validation: 'valid',
      proven: true,
      get copyState() {
        return state();
      },
    })
  );
  expect(screen.getByTestId('content-publish')).toBeDisabled();
  expect(screen.getByTestId('content-publication-status')).toHaveTextContent(
    'Checking publication'
  );
  setState({ kind: 'pending', connection: 'offline' });
  flush();
  expect(screen.getByTestId('content-publish')).toBeEnabled();
  expect(screen.getByTestId('content-publication-status')).toHaveTextContent(
    'Waiting for connection'
  );
});

test('repeating a waiting publication still invokes the existing operation once', async () => {
  let calls = 0;
  mount(() =>
    publication({
      validation: 'valid',
      proven: true,
      pending: 'offline',
      copyState: { kind: 'pending', connection: 'offline' },
      onPublish: async () => {
        calls += 1;
      },
    })
  );
  expect(calls).toBe(0);
  fireEvent.click(screen.getByTestId('content-publish'));
  await waitFor(() => expect(calls).toBe(1));
});

test("a failed publication says so in a toast, whose retry runs it again, under the shell's refusal explanation", async () => {
  let calls = 0;
  mount(() =>
    builder({
      standing: { kind: 'publish' },
      refusal: <span>Earlier publication was refused.</span>,
      publication: publication({
        validation: 'valid',
        proven: true,
        copyState: { kind: 'draft' },
        onPublish: async () => {
          calls += 1;
          if (calls === 1) throw new Error('The pack puzzle is unavailable.');
        },
      }),
    })
  );
  fireEvent.click(screen.getByTestId('content-publish'));
  await waitFor(() =>
    expect(screen.getByTestId('toast')).toHaveTextContent("Couldn't publish")
  );
  expect(screen.getByTestId('content-publish')).toHaveTextContent(/^Publish$/);
  expect(
    screen.getByText('Earlier publication was refused.')
  ).toBeInTheDocument();
  fireEvent.click(screen.getByTestId('toast-retry'));
  await waitFor(() => expect(calls).toBe(2));
});

for (const current of [true, false]) {
  test(`an unchanged edition keeps the idempotent repeat action, current=${current}`, async () => {
    let calls = 0;
    mount(() =>
      publication({
        validation: 'valid',
        proven: true,
        published: true,
        copyState: { kind: 'edition', current },
        onPublish: async () => {
          calls += 1;
        },
      })
    );
    const repeat = screen.getByTestId('content-publish');
    expect(repeat).toHaveTextContent('Publish again');
    expect(screen.getByTestId('content-publication-status')).toHaveTextContent(
      current ? 'Published' : 'Previously published'
    );
    fireEvent.click(repeat);
    await waitFor(() => expect(calls).toBe(1));
  });
}
