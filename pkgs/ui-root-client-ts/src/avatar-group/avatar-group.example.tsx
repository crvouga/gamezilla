import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { AvatarGroup } from '@pkgs/ui-root-client-ts/avatar-group';
import { useThemeTokens } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { sampleAvatarSvg } from '../../storybook/fixtures/avatar-sample-svg';
import { ExampleRoot } from '../../storybook/fixtures/example-root';

function Section(props: { label: string; children: JSX.Element }): JSX.Element {
  return (
    <div class="box gap-2">
      <p class="text textFootnote">{props.label}</p>
      {props.children}
    </div>
  );
}

const CROWD: readonly number[] = Array.from({ length: 1243 }, (_, i) => i);

function OverlapSections(props: { svg: string }): JSX.Element {
  return (
    <>
      <Section label="Default overlap (40% of size), canvas rings">
        <AvatarGroup size="sm">
          <Avatar initials="A" size="sm" />
          <Avatar initials="B" size="sm" background="success" />
          <Avatar size="sm" />
          <Avatar svg={props.svg} size="sm" />
        </AvatarGroup>
      </Section>
      <Section label="maxVisible={3} shows the +N disc">
        <AvatarGroup size="md" maxVisible={3}>
          <Avatar initials="JD" size="md" />
          <Avatar initials="AB" size="md" background="success" />
          <Avatar initials="XY" size="md" background="warning" />
          <Avatar initials="ZZ" size="md" background="destructive" />
          <Avatar uri="https://i.pravatar.cc/100?u=9" size="md" />
        </AvatarGroup>
      </Section>
      <Section label="Every kind in one strip: you, a person, a guest, a bot, an open seat">
        <AvatarGroup size="md">
          <Avatar you initials="ME" size="md" />
          <Avatar initials="JD" size="md" />
          <Avatar kind="guest" size="md" />
          <Avatar kind="bot" size="md" />
          <Avatar kind="emptySeat" size="md" />
        </AvatarGroup>
      </Section>
    </>
  );
}

function StripSections(): JSX.Element {
  return (
    <>
      <Section label="A big crowd: the +N disc is compact from 1,000">
        <AvatarGroup size="sm" maxVisible={3}>
          <For each={CROWD}>
            {(index) => <Avatar initials={String(index % 10)} size="sm" />}
          </For>
        </AvatarGroup>
      </Section>
      <Section label="Tighter overlap (8px), size 48">
        <AvatarGroup size="lg" overlap={8}>
          <Avatar size="lg" />
          <Avatar initials="M" size="lg" />
          <Avatar initials="K" size="lg" background="info" />
        </AvatarGroup>
      </Section>
      <Section label="onClick makes the strip one button (hover, focus)">
        <AvatarGroup
          size="sm"
          maxVisible={4}
          onClick={() => undefined}
          aria-label="Members"
        >
          <Avatar initials="1" size="sm" />
          <Avatar initials="2" size="sm" background="success" />
          <Avatar initials="3" size="sm" background="warning" />
          <Avatar initials="4" size="sm" background="destructive" />
          <Avatar initials="5" size="sm" />
        </AvatarGroup>
      </Section>
    </>
  );
}

export default function AvatarGroupExample(): JSX.Element {
  const tokens = useThemeTokens();
  const svg = (): string => sampleAvatarSvg(tokens.palette(), 'success');
  return (
    <ExampleRoot>
      <div class="box gap-6">
        <OverlapSections svg={svg()} />
        <StripSections />
      </div>
    </ExampleRoot>
  );
}
