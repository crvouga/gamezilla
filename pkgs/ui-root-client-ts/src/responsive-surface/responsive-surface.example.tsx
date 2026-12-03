import { Button } from '@pkgs/ui-root-client-ts/button';
import { OverflowMenuButton } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import type { ModalSize } from '@pkgs/ui-root-shared-ts/modal-size';
import type { JSX } from '@solidjs/web';
import { createSignal, For } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';

const SIZES: readonly ModalSize[] = ['small', 'medium', 'large', 'fullWidth'];

type OpenSurface = ModalSize | 'untitled' | 'locked';

export default function ResponsiveSurfaceExample(): JSX.Element {
  const [openSize, setOpenSize] = createSignal<OpenSurface | null>(null);

  return (
    <ExampleRoot>
      <p class="text textCaption">
        {
          'Open a content panel to see a desktop drawer or a mobile bottom sheet. Finishing up opens a focused modal.'
        }
      </p>
      <div class="box flex-col gap-2">
        <OverflowMenuButton
          label="Quick actions"
          aria-label="Quick actions"
          actions={[
            {
              id: 'details',
              label: 'View details',
              onClick: () => setOpenSize('medium'),
            },
          ]}
        />
        <For each={SIZES}>
          {(size) => (
            <Button
              title={`Open — ${size}`}
              onClick={() => setOpenSize(size)}
            />
          )}
        </For>
        <Button
          title="Open — untitled (close only)"
          intent="neutral"
          onClick={() => setOpenSize('untitled')}
        />
        <Button
          title="Open — not closable"
          intent="neutral"
          onClick={() => setOpenSize('locked')}
        />
      </div>
      <For each={SIZES}>
        {(size) => (
          <ResponsiveSurface
            visible={openSize() === size}
            onClose={() => setOpenSize(null)}
            title={`Size: ${size}`}
            size={size}
          >
            <p class="text">
              {'Surface body. Close via X, backdrop click, or Escape.'}
            </p>
          </ResponsiveSurface>
        )}
      </For>
      <ResponsiveSurface
        visible={openSize() === 'untitled'}
        onClose={() => setOpenSize(null)}
        size="medium"
      >
        <p class="text">
          {'Untitled surface — close control only in the header.'}
        </p>
      </ResponsiveSurface>
      <ResponsiveSurface
        visible={openSize() === 'locked'}
        onClose={() => setOpenSize(null)}
        title="Finishing up"
        presentation="modal"
        closable={false}
      >
        <div class="box gap-4">
          <p class="text textBody text-text-secondary">
            {'No close control, scrim or Escape dismissal; the app closes it.'}
          </p>
          <Button title="Done" onClick={() => setOpenSize(null)} />
        </div>
      </ResponsiveSurface>
    </ExampleRoot>
  );
}
