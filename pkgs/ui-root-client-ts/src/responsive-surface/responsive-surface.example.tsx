import { Button } from '@pkgs/ui-root-client-ts/button';
import { OverflowMenuButton } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import type { ModalSize } from '@pkgs/ui-root-shared-ts/modal-size';
import type { JSX } from '@solidjs/web';
import { createSignal, For } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';

const SIZES: readonly ModalSize[] = ['small', 'medium', 'large', 'fullWidth'];

type OpenSurface = ModalSize | 'untitled' | 'locked';

type SurfaceState = {
  readonly openSize: () => OpenSurface | null;
  readonly setOpenSize: (next: OpenSurface | null) => void;
};

function OpenButtons(props: SurfaceState): JSX.Element {
  return (
    <div class="box flex-col gap-2">
      <OverflowMenuButton
        label="Quick actions"
        aria-label="Quick actions"
        actions={[
          {
            id: 'details',
            label: 'View details',
            onClick: () => props.setOpenSize('medium'),
          },
        ]}
      />
      <For each={SIZES}>
        {(size) => (
          <Button
            title={`Open — ${size}`}
            onClick={() => props.setOpenSize(size)}
          />
        )}
      </For>
      <Button
        title="Open — untitled (close only)"
        intent="neutral"
        onClick={() => props.setOpenSize('untitled')}
      />
      <Button
        title="Open — not closable"
        intent="neutral"
        onClick={() => props.setOpenSize('locked')}
      />
    </div>
  );
}

function SizedSurfaces(props: SurfaceState): JSX.Element {
  return (
    <For each={SIZES}>
      {(size) => (
        <ResponsiveSurface
          visible={props.openSize() === size}
          onClose={() => props.setOpenSize(null)}
          title={`Size: ${size}`}
          size={size}
        >
          <p class="text">
            {'Surface body. Close via X, backdrop click, or Escape.'}
          </p>
        </ResponsiveSurface>
      )}
    </For>
  );
}

function SpecialSurfaces(props: SurfaceState): JSX.Element {
  return (
    <>
      <ResponsiveSurface
        visible={props.openSize() === 'untitled'}
        onClose={() => props.setOpenSize(null)}
        size="medium"
      >
        <p class="text">
          {'Untitled surface — close control only in the header.'}
        </p>
      </ResponsiveSurface>
      <ResponsiveSurface
        visible={props.openSize() === 'locked'}
        onClose={() => props.setOpenSize(null)}
        title="Finishing up"
        presentation="modal"
        closable={false}
      >
        <div class="box gap-4">
          <p class="text textBody text-text-secondary">
            {'No close control, scrim or Escape dismissal; the app closes it.'}
          </p>
          <Button title="Done" onClick={() => props.setOpenSize(null)} />
        </div>
      </ResponsiveSurface>
    </>
  );
}

export default function ResponsiveSurfaceExample(): JSX.Element {
  const [openSize, setOpenSize] = createSignal<OpenSurface | null>(null);
  const state: SurfaceState = { openSize, setOpenSize };

  return (
    <ExampleRoot>
      <p class="text textCaption">
        {
          'Open a content panel to see a desktop drawer or a mobile bottom sheet. Finishing up opens a focused modal.'
        }
      </p>
      <OpenButtons {...state} />
      <SizedSurfaces {...state} />
      <SpecialSurfaces {...state} />
    </ExampleRoot>
  );
}
