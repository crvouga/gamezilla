import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

type Story = { id: string; description?: string; snippet?: string };
type Props = Record<string, { required: boolean; description: string }>;
type Component = {
  description?: string;
  jsDocTags?: { summary?: string[] };
  reactComponentMeta?: { props: Props };
  stories: Story[];
};
type DocEntry = { summary: string; content: string };

const manifestUrl = new URL(
  '../.cache/storybook/manifests/components.json',
  import.meta.url
);
const indexUrl = new URL('../.cache/storybook/index.json', import.meta.url);
const docsUrl = new URL('./docs.json', manifestUrl);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isOptionalStringArray(value: unknown): boolean {
  return (
    value === undefined ||
    (Array.isArray(value) && value.every((item) => typeof item === 'string'))
  );
}

function isStory(value: unknown): value is Story {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    isOptionalString(value['description']) &&
    isOptionalString(value['snippet'])
  );
}

function isProps(value: unknown): value is Props {
  return (
    isRecord(value) &&
    Object.values(value).every(
      (prop) =>
        isRecord(prop) &&
        typeof prop['required'] === 'boolean' &&
        typeof prop['description'] === 'string'
    )
  );
}

function isJsDocTags(value: unknown): boolean {
  return (
    value === undefined ||
    (isRecord(value) && isOptionalStringArray(value['summary']))
  );
}

function isReactComponentMeta(value: unknown): boolean {
  return value === undefined || (isRecord(value) && isProps(value['props']));
}

function isComponent(value: unknown): value is Component {
  return (
    isRecord(value) &&
    isOptionalString(value['description']) &&
    isJsDocTags(value['jsDocTags']) &&
    isReactComponentMeta(value['reactComponentMeta']) &&
    Array.isArray(value['stories']) &&
    value['stories'].every(isStory)
  );
}

function isDocEntry(value: unknown): value is DocEntry {
  return (
    isRecord(value) &&
    typeof value['summary'] === 'string' &&
    typeof value['content'] === 'string'
  );
}

function readObjectMember(url: URL, key: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(url, 'utf8'));
  if (!isRecord(parsed)) throw new Error(`${url.pathname} is not an object`);
  const member = parsed[key];
  if (!isRecord(member))
    throw new Error(`${url.pathname} has no ${key} object`);
  return member;
}

function readComponents(): Record<string, Component> {
  const entries = Object.entries(readObjectMember(manifestUrl, 'components'));
  const valid = entries.filter((entry): entry is [string, Component] =>
    isComponent(entry[1])
  );
  if (valid.length !== entries.length)
    throw new Error('The component manifest has malformed components');
  return Object.fromEntries(valid);
}

// regression: storybook-component-descriptions-detached
test('every generated component has its production purpose available to agents', () => {
  const components = readComponents();
  expect(Object.keys(components).length).toBeGreaterThan(0);
  const missing = Object.entries(components)
    .filter(([, component]) => !component.description?.trim())
    .map(([id]) => id);
  expect(missing).toEqual([]);
  // regression: screen-purpose-missing
  for (const id of [
    'screens-notifications-friends',
    'screens-games-numberlink-puzzle',
    'screens-games-numberlink-preview',
    'screens-games-sokoban-puzzle',
  ])
    expect(components[id]?.description?.trim()).toBeTruthy();
  // regression: battleship-board-purpose-detached
  expect(components['screens-games-battleship-board']?.description).toContain(
    "the viewer's own waters"
  );
  const button = components['components-inputs-button'];
  if (!button) throw new Error('Button is missing from the manifest');
  expect(button.jsDocTags?.summary).toContain(
    'Run an action in the current view'
  );
  const contract: Props = button.reactComponentMeta?.props ?? {};
  expect(contract['title']?.required).toBe(true);
  expect(contract['title']?.description).toContain('Visible action label');
  expect(contract['onClick']?.description).toContain('Link for navigation');
});

// regression: storybook-docgen-server-ignores-manifest-tags
test('native manifest curation keeps focused examples and preserves gallery URLs', () => {
  const components = readComponents();
  const indexEntries = readObjectMember(indexUrl, 'entries');
  for (const [id, component] of Object.entries(components)) {
    const stories = component.stories;
    const gallery = `${id}--states`;
    if (
      indexEntries[gallery] &&
      !stories.some((story) => story.id === gallery)
    ) {
      expect(stories.length).toBeGreaterThan(0);
      for (const story of stories) {
        expect(story.description?.trim()).toBeTruthy();
      }
    }
  }
  const id = 'components-inputs-button';
  const button = components[id];
  if (!button) throw new Error('Button is missing from the manifest');
  expect(
    button.stories.find((story) => story.id === `${id}--states`)
  ).toBeUndefined();
  expect(
    button.stories.find((story) => story.id === `${id}--arg-updates`)
  ).toBeUndefined();
  expect(indexEntries[`${id}--states`]).toBeDefined();
  expect(indexEntries[`${id}--arg-updates`]).toBeDefined();
  const interactive = button.stories.find(
    (story) => story.id === `${id}--interactive`
  );
  expect(interactive?.description).toContain('main action in a view');
  expect(interactive?.snippet).toContain('title="Save"');
});

test('the docs manifest carries the explicit guide summary and static guidance', () => {
  const guide = readObjectMember(docsUrl, 'docs')['start-here--docs'];
  if (!isDocEntry(guide))
    throw new Error('Start here is missing from the docs manifest');
  expect(guide.summary).toBe(
    'Build and review production Solid UI with native Storybook features and automated evidence.'
  );
  expect(guide.content).toContain(
    'The component manifest embeds prop descriptions and focused usage examples;'
  );
});
