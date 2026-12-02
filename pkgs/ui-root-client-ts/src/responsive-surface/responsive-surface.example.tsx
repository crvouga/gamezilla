import { Button } from '@pkgs/ui-root-client-ts/button';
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
          'A modal centered on the scrim at every width: raised paper, 20px radius, the float shadow. Compact layouts use the whole width inside a 16px margin; wide layouts use the size bucket. Long content scrolls inside the modal.'
        }
      </p>
      <OpenButtons {...state} />
      <SizedSurfaces {...state} />
      <SpecialSurfaces {...state} />
    </ExampleRoot>
  );
}
