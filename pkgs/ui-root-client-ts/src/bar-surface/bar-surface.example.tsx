/** @jsxImportSource @solidjs/web */

import { AppBar, LiveSpacePill } from '@pkgs/ui-root-client-ts/app-bar';
import { AppLogo } from '@pkgs/ui-root-client-ts/app-logo';
import {
  type BarAccent,
  BarSurface,
} from '@pkgs/ui-root-client-ts/bar-surface';
import { BottomTabBar } from '@pkgs/ui-root-client-ts/bottom-tab-bar';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  BellIcon,
  CircleStopIcon,
  LayoutGridIcon,
  Minimize2Icon,
  SearchIcon,
  UserIcon,
  UsersIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { SpaceBar } from '@pkgs/ui-root-client-ts/space-shell';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { ExampleSection } from '../../storybook/fixtures/example-section';

const noop = (): void => undefined;

const NAV = [
  { id: 'spaces', label: 'Spaces', icon: LayoutGridIcon, active: true },
  { id: 'search', label: 'Search', icon: SearchIcon, active: false },
  { id: 'inbox', label: 'Notifications', icon: BellIcon, active: false },
  { id: 'profile', label: 'Profile', icon: UserIcon, active: false },
].map((item) => ({ ...item, onClick: noop }));

const ACCENTS: readonly BarAccent[] = [
  'primary',
  'amber',
  'coral',
  'mint',
  'sky',
];

/** The bar itself: a bar, a sheet, each accent with tape, and its keys. */
function MaterialSections(): JSX.Element {
  return (
    <>
      <ExampleSection title="BarSurface: a bar and a sheet in the table's plastic">
        <StackVertical gap="lg">
          <BarSurface shape="bar">
            <P variant="bodyBold">{'A bar'}</P>
            <P variant="caption">{'Text and its secondary role'}</P>
          </BarSurface>
          <BarSurface shape="sheet">
            <P variant="bodyBold">{'A sheet'}</P>
            <P>{"Text, icons and focus keep the app's roles."}</P>
          </BarSurface>
        </StackVertical>
      </ExampleSection>
      <ExampleSection title="A space's bar: raised plastic washed with its accent, and taped">
        <StackVertical gap="lg">
          <For each={ACCENTS}>
            {(accent) => (
              <BarSurface shape="bar" accent={accent} tape>
                <P variant="bodyBold">{`Accent: ${accent}`}</P>
              </BarSurface>
            )}
          </For>
        </StackVertical>
      </ExampleSection>
      <ExampleSection title="Keys on a bar: secondary plastic, and coral outline to end">
        <BarSurface shape="bar">
          <StackHorizontal gap="sm" align="center" wrap>
            <Button
              title="People"
              icon={UsersIcon}
              intent="neutral"
              variant="solid"
            />
            <Button
              title="Minimize"
              icon={Minimize2Icon}
              intent="neutral"
              variant="solid"
            />
            <Button
              title="End"
              icon={CircleStopIcon}
              intent="danger"
              variant="outline"
            />
            <Button
              title="People"
              icon={UsersIcon}
              intent="neutral"
              variant="solid"
              disabled
            />
            <Button
              title="End"
              icon={CircleStopIcon}
              intent="danger"
              variant="outline"
              disabled
            />
          </StackHorizontal>
        </BarSurface>
      </ExampleSection>
    </>
  );
}

/** The shell's bars: the three states, the pill and the tab bar. */
function ShellSections(): JSX.Element {
  return (
    <>
      <ExampleSection title="State A: the app bar">
        <AppBar
          leading={<AppLogo name="acme" size={32} />}
          items={NAV}
          trailing={<P variant="bodyBold">{'CV'}</P>}
        />
      </ExampleSection>
      <ExampleSection title="State B: an open space's bar replaces it">
        <SpaceBar
          spaceName="crvouga's space"
          title="Chess"
          onBack={noop}
          onMembers={noop}
          onSettings={noop}
          onEnd={noop}
          onMinimize={noop}
        />
      </ExampleSection>
      <ExampleSection title="State C: the app bar with a minimized space's live pill">
        <AppBar
          leading={<AppLogo name="acme" size={32} />}
          items={NAV}
          live={
            <LiveSpacePill
              title="Chess"
              detail="your turn"
              label="Return to Chess, your turn"
              onOpen={noop}
            />
          }
          trailing={<P variant="bodyBold">{'CV'}</P>}
        />
      </ExampleSection>
      <ExampleSection title="The live pill: live and reconnecting">
        <StackHorizontal gap="md" align="center" wrap>
          <LiveSpacePill
            title="Chess"
            detail="your turn"
            label="Return to Chess, your turn"
            onOpen={noop}
          />
          <LiveSpacePill
            title="Battleship"
            detail="reconnecting"
            status="reconnecting"
            label="Return to Battleship, reconnecting"
            onOpen={noop}
          />
          <LiveSpacePill
            title="2 live spaces"
            label="Show your 2 live spaces"
            onOpen={noop}
          />
        </StackHorizontal>
      </ExampleSection>
      <ExampleSection title="Phone: the tab bar, the pill docked above it">
        <BottomTabBar
          aria-label="Navigation"
          dock={
            <LiveSpacePill
              title="Chess"
              detail="your turn"
              label="Return to Chess, your turn"
              placement="dock"
              onOpen={noop}
            />
          }
          items={NAV.map((item) => ({
            id: item.id,
            label: item.label,
            icon: item.icon,
            current: item.active,
            onPress: noop,
            badge: item.id === 'inbox' ? '3' : undefined,
          }))}
        />
      </ExampleSection>
    </>
  );
}

/** Every bar the shell draws, in every state it can be in. */
export default function BarSurfaceExample(): JSX.Element {
  return (
    <ExampleRoot gap="xl">
      <MaterialSections />
      <ShellSections />
    </ExampleRoot>
  );
}
