// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function fieldOf(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

function messageOf(failure: unknown, fallback: string): string {
  const message = fieldOf(failure, 'message');
  return typeof message === 'string' ? message : fallback;
}

function storyErrors(component: unknown): string[] {
  const stories = fieldOf(component, 'stories');
  if (!Array.isArray(stories)) return [];
  return stories.flatMap((story: unknown) => {
    const error = fieldOf(story, 'error');
    if (!error) return [];
    const id = String(fieldOf(story, 'id'));
    return [`${id}: ${messageOf(error, 'invalid story snippet')}`];
  });
}

function componentErrors(id: string, component: unknown): string[] {
  const error = fieldOf(component, 'error');
  const componentFailure = error
    ? [`${id}: ${messageOf(error, 'invalid component manifest')}`]
    : [];
  return [...componentFailure, ...storyErrors(component)];
}

export function manifestErrors(directory: string): string[] {
  const components = fieldOf(
    JSON.parse(
      readFileSync(resolve(directory, 'manifests/components.json'), 'utf8')
    ),
    'components'
  );
  if (!isRecord(components))
    throw new Error('manifests/components.json has no components');
  return Object.entries(components).flatMap(([id, component]) =>
    componentErrors(id, component)
  );
}
