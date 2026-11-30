/** @jsxImportSource @solidjs/web */

/**
 * `Retheme` -- proof that the token layer alone themes the product. Picking
 * a palette overrides six primitive variables on the document root, built
 * from other primitives so no new color is spelled: every role that aliases
 * them (keys, links, focus, switches, selection, badges, progress) repaints,
 * and so does every other story in this frame until the palette is reset.
 * The same override in `design-tokens.json` (or a browser's devtools on
 * `:root`) rethemes the running app.
 */

import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Chip } from '@pkgs/ui-root-client-ts/chip';
import { ProgressBar } from '@pkgs/ui-root-client-ts/progress-bar';
import { SegmentedControl } from '@pkgs/ui-root-client-ts/segmented-control';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Switch } from '@pkgs/ui-root-client-ts/switch';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, onCleanup } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { ExampleSection } from '../../storybook/fixtures/example-section';

type Palette = 'violet' | 'mint' | 'coral';

/** The primitives a retheme edits, each pointed at another primitive. */
const PRIMITIVES = [
  'primary',
  'primary-face',
  'primary-deep',
  'primary-lip',
  'primary-glow',
  'toggle-on',
] as const;

const PALETTES: Readonly<
  Record<Exclude<Palette, 'violet'>, Readonly<Record<string, string>>>
> = {
  mint: {
    primary: 'mint',
    'primary-face': 'mint-top',
    'primary-deep': 'mint',
    'primary-lip': 'mint-lip',
    'primary-glow': 'mint-top',
    'toggle-on': 'mint-lip',
  },
  coral: {
    primary: 'coral',
    'primary-face': 'coral-top',
    'primary-deep': 'coral',
    'primary-lip': 'coral-lip',
    'primary-glow': 'coral-top',
    'toggle-on': 'coral-lip',
  },
};

function applyPalette(palette: Palette): () => void {
  const root = document.documentElement.style;
  const clear = () => {
    for (const name of PRIMITIVES) root.removeProperty(`--ui-color-${name}`);
  };
  clear();
  if (palette !== 'violet') {
    for (const name of PRIMITIVES)
      root.setProperty(
        `--ui-color-${name}`,
        `var(--ui-color-${PALETTES[palette][name]})`
      );
  }
  return clear;
}

export default function RethemeExample(): JSX.Element {
  const [palette, setPalette] = createSignal<Palette>('violet');
  const [on, setOn] = createSignal(true);
  const [chip, setChip] = createSignal(true);
  createEffect(palette, (chosen) => applyPalette(chosen));
  onCleanup(() => applyPalette('violet'));
  return (
    <ExampleRoot gap="xl">
      <ExampleSection title="Edit six primitives; every role follows">
        <SegmentedControl
          aria-label="Palette"
          segments={[
            { key: 'violet', label: 'Violet (tokens)' },
            { key: 'mint', label: 'Mint' },
            { key: 'coral', label: 'Coral' },
          ]}
          selected={palette()}
          onSelect={setPalette}
          dataSet={{ testid: 'retheme-palette' }}
        />
      </ExampleSection>
      <ExampleSection title="Components reading the primary roles">
        <StackVertical gap="lg">
          <StackHorizontal gap="sm" align="center" wrap>
            <Button title="Play now" intent="primary" />
            <Button title="Claim" intent="reward" />
            <Button title="Settings" intent="neutral" />
            <Button title="Learn more" intent="primary" variant="ghost" />
          </StackHorizontal>
          <StackHorizontal gap="md" align="center" wrap>
            <Switch value={on()} onValueChange={setOn} label="Sounds" />
            <Chip
              label="Ranked"
              selected={chip()}
              onClick={() => setChip(!chip())}
            />
            <Badge label="Your turn" />
            <Badge label="3" tone="solid" size="sm" />
          </StackHorizontal>
          <ProgressBar label="Season pass" progress={0.62} />
        </StackVertical>
      </ExampleSection>
    </ExampleRoot>
  );
}
