import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { requireRecord } from './checked-json';

const ROOT = join(import.meta.dirname, '../../..');

test('graphify install does not write an agent skill', () => {
  const source = readFileSync(
    join(import.meta.dirname, 'graphify-install.ts'),
    'utf8'
  );
  expect(source).not.toContain('.agents/skills');
  expect(source).not.toContain('SKILL.md');
  expect(source).not.toContain('--platform');
});

test('graphify is a pinned mise tool, never a hand-installed one', () => {
  const tools = requireRecord(
    requireRecord(
      Bun.TOML.parse(readFileSync(join(ROOT, 'mise.toml'), 'utf8')),
      'mise.toml'
    )['tools'],
    'mise.toml tools'
  );
  expect(tools['pipx:graphifyy']).toMatchObject({
    version: expect.stringMatching(/^\d+\.\d+\.\d+$/),
    extras: 'terraform',
  });
  expect(tools['uv']).toMatch(/^\d+\.\d+\.\d+$/);
});

test('the generated graph is gitignored and agent skill dirs are not', () => {
  const ignore = readFileSync(join(ROOT, '.gitignore'), 'utf8').split('\n');
  expect(ignore).toContain('graphify-out/');
  expect(ignore).not.toContain('/.agents/skills/graphify/');
  expect(ignore).not.toContain('/.claude/skills/graphify');
});
