import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Chip } from '@pkgs/ui-root-client-ts/chip';
import { ProgressBar } from '@pkgs/ui-root-client-ts/progress-bar';
import { SegmentedControl } from '@pkgs/ui-root-client-ts/segmented-control';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Switch } from '@pkgs/ui-root-client-ts/switch';
import { COLOR_REFERENCES } from '@pkgs/ui-root-shared-ts/color-palette';
import type { ColorTokenName } from '@pkgs/ui-root-shared-ts/colors-types';
import {
  COLOR_TOKEN_NAMES,
  colorValue,
  kebab,
  materialVariables,
} from '@pkgs/ui-root-shared-ts/document-palette';
import { duration, easing } from '@pkgs/ui-root-shared-ts/motion';
import { radiusRole, spaceSize } from '@pkgs/ui-root-shared-ts/scale';
import {
  SURFACE_ROLES,
  type SurfaceRoleName,
} from '@pkgs/ui-root-shared-ts/surface-roles';
import { textStyles } from '@pkgs/ui-root-shared-ts/typography';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, For, onCleanup } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { ExampleSection } from '../../storybook/fixtures/example-section';

const GAME = /^(game|board|player|path|monogram)/;

const COLOR_GROUPS: readonly {
  title: string;
  names: readonly ColorTokenName[];
}[] = [
  {
    title: 'Primitives (edit these to retheme)',
    names: COLOR_TOKEN_NAMES.filter(
      (name) => COLOR_REFERENCES[name] === undefined && !GAME.test(name)
    ),
  },
  {
    title: 'Roles (each reads a primitive)',
    names: COLOR_TOKEN_NAMES.filter(
      (name) => COLOR_REFERENCES[name] !== undefined && !GAME.test(name)
    ),
  },
  {
    title: 'Boards, seats and paths',
    names: COLOR_TOKEN_NAMES.filter((name) => GAME.test(name)),
  },
];

const MATERIALS = materialVariables().map(([name]) => name);
const FINISHES = MATERIALS.filter((name) => name.startsWith('--ui-finish-'));
const ELEVATIONS = MATERIALS.filter((name) => name.startsWith('--ui-elev-'));
const DROPS = MATERIALS.filter((name) => name.startsWith('--ui-drop-'));

export default function ThemeTokensExample(): JSX.Element {
  return (
    <ExampleRoot gap="xl">
      <For each={COLOR_GROUPS}>
        {(group) => (
          <Section title={group.title}>
            <For each={group.names}>
              {(name) => <ColorSwatch name={name} />}
            </For>
          </Section>
        )}
      </For>
      <Section title="Surface roles (the physical model)">
        <For each={Object.entries(SURFACE_ROLES)}>
          {([name, role]) => (
            <RoleSample name={name as SurfaceRoleName} role={role} />
          )}
        </For>
      </Section>
      <Section title="Finishes (--ui-finish-*)">
        <For each={FINISHES}>
          {(name) => (
            <Sample name={name} style={{ background: `var(${name})` }} />
          )}
        </For>
      </Section>
      <Section title="Elevations (--ui-elev-*, --ui-drop-*)">
        <For each={ELEVATIONS}>
          {(name) => (
            <Sample name={name} style={{ 'box-shadow': `var(${name})` }} />
          )}
        </For>
        <For each={DROPS}>
          {(name) => <Sample name={name} style={{ filter: `var(${name})` }} />}
        </For>
      </Section>
      <TypeStyles />
      <Scales />
    </ExampleRoot>
  );
}

function Section(props: { title: string; children: JSX.Element }): JSX.Element {
  return (
    <section class="box gap-3">
      <h2 class="text textHeading">{props.title}</h2>
      <div class="box flex-row flex-wrap gap-3">{props.children}</div>
    </section>
  );
}

function ColorSwatch(props: { name: ColorTokenName }): JSX.Element {
  const variable = () => `--ui-color-${kebab(props.name)}`;
  return (
    <div class="card w-40 p-0 overflow-hidden" data-token={variable()}>
      <div class="box h-12" style={{ background: `var(${variable()})` }} />
      <div class="box px-2 py-1">
        <p class="text textCaption line-clamp-1">{props.name}</p>
        <p class="text textFootnote line-clamp-1">{colorValue(props.name)}</p>
      </div>
    </div>
  );
}

function RoleSample(props: {
  name: SurfaceRoleName;
  role: (typeof SURFACE_ROLES)[SurfaceRoleName];
}): JSX.Element {
  const finish = () => props.role.finishes[0];
  const elevation = () => props.role.elevations[0];
  return (
    <div
      class="box w-40 gap-2 items-center"
      data-token={`surface-role-${props.name}`}
    >
      <div
        class="box w-24 h-16 rounded-card"
        style={{
          background: `var(--ui-finish-${finish()}) var(--ui-color-surface)`,
          'box-shadow':
            elevation() === undefined
              ? 'none'
              : `var(--ui-elev-${elevation()})`,
        }}
      />
      <p class="text textFootnote line-clamp-1">{props.name}</p>
      <p class="text textFootnote">{props.role.summary}</p>
    </div>
  );
}

function Sample(props: {
  name: string;
  style: JSX.CSSProperties;
}): JSX.Element {
  return (
    <div class="box w-40 gap-2 items-center" data-token={props.name}>
      <div
        class="box w-24 h-16 rounded-card bg-surface-elevated"
        style={props.style}
      />
      <p class="text textFootnote line-clamp-1">{props.name}</p>
    </div>
  );
}

function TypeStyles(): JSX.Element {
  return (
    <section class="box gap-3">
      <h2 class="text textHeading">Type styles</h2>
      <For each={Object.keys(textStyles)}>
        {(style) => (
          <div class="box gap-1" data-token={`--ui-text-${style}`}>
            <p
              class="text"
              style={{
                'font-family': `var(--ui-text-${style}-family)`,
                'font-size': `var(--ui-text-${style}-size)`,
                'font-weight': `var(--ui-text-${style}-weight)`,
                'line-height': `var(--ui-text-${style}-leading)`,
                'font-variant-numeric': 'tabular-nums',
              }}
            >
              {`${style} · Pick a game 0123456789`}
            </p>
          </div>
        )}
      </For>
    </section>
  );
}

function Scales(): JSX.Element {
  return (
    <>
      <Section title="Radius roles">
        <For each={Object.entries(radiusRole)}>
          {([name, px]) => (
            <Sample
              name={`--ui-radius-${name} · ${px}px`}
              style={{ 'border-radius': `var(--ui-radius-${name})` }}
            />
          )}
        </For>
      </Section>
      <Section title="Spacing">
        <For each={Object.entries(spaceSize)}>
          {([name, px]) => (
            <div class="box gap-1" data-token={`--ui-space-${name}`}>
              <div
                class="box h-3 bg-tint rounded-full"
                style={{ width: `var(--ui-space-${name})` }}
              />
              <p class="text textFootnote">{`${name} · ${px}px`}</p>
            </div>
          )}
        </For>
      </Section>
      <Section title="Motion">
        <For each={[...Object.entries(duration), ...Object.entries(easing)]}>
          {([name, value]) => (
            <p class="text textCaption">{`${name}: ${String(value)}`}</p>
          )}
        </For>
      </Section>
    </>
  );
}

type Palette = 'violet' | 'mint' | 'coral';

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

export function RethemeExample(): JSX.Element {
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
