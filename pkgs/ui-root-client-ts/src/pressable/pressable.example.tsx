import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { RadiusToken } from '@pkgs/ui-root-shared-ts/token-names';
import type { JSX } from '@solidjs/web';
import { createSignal, For } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { ExampleSection } from '../../storybook/fixtures/example-section';

const TABS = ['Play', 'Puzzles', 'Friends'] as const;

function Kinds(): JSX.Element {
  const [count, setCount] = createSignal(0);
  return (
    <>
      <ExampleSection title="button: onPress">
        <Pressable
          onPress={() => setCount((n) => n + 1)}
          direction="horizontal"
          align="center"
          justify="between"
          gap="sm"
          paddingX="lg"
          minHeight="row"
          shape="control"
        >
          <P variant="label">{'Press me'}</P>
          <Text variant="caption" numeral>
            {String(count())}
          </Text>
        </Pressable>
      </ExampleSection>
      <ExampleSection title="link: href, and href with onPress">
        <Pressable href="#games" paddingX="lg" paddingY="md" shape="control">
          <P variant="label">{'A real link'}</P>
        </Pressable>
        <Pressable
          href="#handled"
          onPress={() => setCount((n) => n + 1)}
          paddingX="lg"
          paddingY="md"
          shape="control"
        >
          <P variant="label">{'A link handled in place'}</P>
        </Pressable>
      </ExampleSection>
      <ExampleSection title="tint false, disabled, disabled link">
        <Pressable tint={false} paddingX="lg" paddingY="md" shape="control">
          <P variant="label">{'No tint'}</P>
        </Pressable>
        <Pressable disabled paddingX="lg" paddingY="md" shape="control">
          <P variant="label">{'Disabled'}</P>
        </Pressable>
        <Pressable
          href="#nowhere"
          disabled
          paddingX="lg"
          paddingY="md"
          shape="control"
        >
          <P variant="label">{'Disabled link'}</P>
        </Pressable>
      </ExampleSection>
    </>
  );
}

function ToggleSection(props: {
  pressed: boolean;
  onToggle: () => void;
}): JSX.Element {
  return (
    <ExampleSection title="pressed: a toggle">
      <Pressable
        pressed={props.pressed}
        onPress={props.onToggle}
        shape="round"
        self="start"
      >
        <Surface
          tone={props.pressed ? 'tint-subtle' : 'muted'}
          radius="full"
          paddingX="lg"
          paddingY="xs"
        >
          <Text variant="label" tone={props.pressed ? 'tint' : 'default'}>
            {props.pressed ? 'Following' : 'Follow'}
          </Text>
        </Surface>
      </Pressable>
    </ExampleSection>
  );
}

function TabSection(props: {
  tab: (typeof TABS)[number];
  onTab: (name: (typeof TABS)[number]) => void;
}): JSX.Element {
  return (
    <ExampleSection title="selected: the chosen item of a set">
      <StackHorizontal gap="xs">
        <For each={TABS}>
          {(name) => (
            <Pressable
              selected={props.tab === name}
              onPress={() => props.onTab(name)}
              shape="control"
              grow
            >
              <Surface
                tone={props.tab === name ? 'tint-subtle' : 'transparent'}
                radius="control"
                align="center"
                paddingY="sm"
              >
                <Text variant="label">{name}</Text>
              </Surface>
            </Pressable>
          )}
        </For>
      </StackHorizontal>
    </ExampleSection>
  );
}

function PageAndMenuSection(props: {
  expanded: boolean;
  onToggle: () => void;
}): JSX.Element {
  return (
    <ExampleSection title="current page, aria-expanded with aria-controls and aria-haspopup">
      <Pressable href="#here" current="page" paddingY="sm" shape="control">
        <P variant="label">{'The current page'}</P>
      </Pressable>
      <Pressable
        aria-expanded={props.expanded}
        aria-controls="pressable-example-menu"
        aria-haspopup="menu"
        onPress={props.onToggle}
        paddingY="sm"
        shape="control"
      >
        <P variant="label">{'Opens a menu'}</P>
      </Pressable>
    </ExampleSection>
  );
}

function States(): JSX.Element {
  const [pressed, setPressed] = createSignal(false);
  const [tab, setTab] = createSignal<(typeof TABS)[number]>('Play');
  const toggle = () => setPressed((on) => !on);
  return (
    <>
      <ToggleSection pressed={pressed()} onToggle={toggle} />
      <TabSection tab={tab()} onTab={setTab} />
      <PageAndMenuSection expanded={pressed()} onToggle={toggle} />
    </>
  );
}

const SHAPES = ['control', 'card', 'chip', 'round'] as const;
const SHAPE_RADIUS: Readonly<Record<(typeof SHAPES)[number], RadiusToken>> = {
  control: 'control',
  card: 'card',
  chip: 'sm',
  round: 'full',
};

function Layout(): JSX.Element {
  return (
    <>
      <ExampleSection title="shape: the focus ring and the tint follow it">
        <StackHorizontal gap="sm" wrap>
          <For each={SHAPES}>
            {(shape) => (
              <Pressable shape={shape}>
                <Surface
                  tone="muted"
                  radius={SHAPE_RADIUS[shape]}
                  paddingX="lg"
                  paddingY="md"
                >
                  <Text variant="caption" tone="default">
                    {shape}
                  </Text>
                </Surface>
              </Pressable>
            )}
          </For>
        </StackHorizontal>
      </ExampleSection>
      <ExampleSection title="vertical, grow, tabStop false, aria-label">
        <StackHorizontal gap="sm">
          <Pressable grow gap="xs" padding="md" shape="control">
            <P variant="label">{'Vertical'}</P>
            <P variant="caption">{'Two lines, one target'}</P>
          </Pressable>
          <Pressable
            tabStop={false}
            aria-label="Not in the tab order"
            padding="md"
            shape="control"
          >
            <P variant="caption">{'tabStop false'}</P>
          </Pressable>
        </StackHorizontal>
      </ExampleSection>
    </>
  );
}

export default function PressableExample(): JSX.Element {
  return (
    <ExampleRoot>
      <StackVertical gap="lg">
        <Kinds />
        <States />
        <Layout />
      </StackVertical>
    </ExampleRoot>
  );
}
