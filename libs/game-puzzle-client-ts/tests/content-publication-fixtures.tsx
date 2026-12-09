import { expect } from 'bun:test';
import {
  ContentPublicationControlsView,
  type ContentPublicationControlsViewProps,
} from '@libs/puzzle-publication-client-ts/content-publication-controls-view';
import {
  ContentAuthorScreenView,
  type ContentAuthorScreenViewProps,
} from '@libs/puzzle-workspace-client-ts/content-author-screen-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { ToastProvider } from '@pkgs/ui-root-client-ts/toaster';
import { screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';

export const DESKTOP = { width: 1440, height: 900 } as const;
export const PHONE = { width: 390, height: 844 } as const;
export const resolved = async (): Promise<void> => undefined;

export function mount(
  ui: () => JSX.Element,
  size: { width: number; height: number } = DESKTOP
): void {
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={size}>
        <ToastProvider>{ui()}</ToastProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
}

export function publication(
  overrides: Partial<ContentPublicationControlsViewProps> = {}
): JSX.Element {
  return (
    <ContentPublicationControlsView
      copyState={{ kind: 'draft' }}
      kind="puzzle"
      validation="unchecked"
      validationMessage=""
      proven={false}
      pending={null}
      published={false}
      disabled={false}
      before={(next) => (
        <button
          type="button"
          data-testid="playtest"
          data-variant={next() ? 'solid' : 'outline'}
        />
      )}
      onValidate={resolved}
      onPublish={resolved}
      onViewPublication={() => undefined}
      onWithdraw={() => undefined}
      {...overrides}
    />
  );
}

export function states(): (string | null)[] {
  return [
    ...screen.getByTestId('content-publication-steps').querySelectorAll('li'),
  ].map((step) => step.getAttribute('data-state'));
}

export function lead(): HTMLElement {
  const track = screen.getByTestId('content-publication-steps');
  const solid = [
    ...document.querySelectorAll<HTMLElement>('[data-variant="solid"]'),
  ].filter((button) => !track.contains(button));
  expect(solid.length).toBe(1);
  const only = solid[0];
  if (only === undefined) throw new Error('no lead action');
  return only;
}

export function builder(
  overrides: Partial<ContentAuthorScreenViewProps> = {}
): JSX.Element {
  return (
    <ContentAuthorScreenView
      status="ready"
      documentId="doc-1"
      kind="puzzle"
      body={{
        title: 'Two crates',
        description: 'Push both crates.',
        difficulty: 'Easy',
        definition: '',
      }}
      save={{ saving: false, dirty: false, error: null }}
      conflicted={false}
      metadataDisabled={false}
      disabled={false}
      place={{ screen: 'publish' }}
      onOpen={() => undefined}
      standing={{ kind: 'playtest' }}
      publication={publication({
        before: (next) => (
          <button
            type="button"
            data-testid="playtest"
            data-variant={next() ? 'solid' : 'outline'}
          />
        ),
      })}
      stage={<span data-testid="editor" />}
      onChangeBody={() => undefined}
      onSaveAgain={() => undefined}
      onReturnToLibrary={() => undefined}
      onLeave={() => undefined}
      {...overrides}
    />
  );
}
