import { expect, test } from 'bun:test';
import {
  ALLOWED_MARKDOWN_BYTES,
  agentTextErrors,
  byteBudgetErrors,
  forbiddenPath,
  skillsLockErrors,
} from './agent-text';

test('unstructured text, docs, skills and instruction files are forbidden by default', () => {
  for (const path of [
    'AGENTS.md',
    '.windsurf/rules/AGENTS.md',
    'CLAUDE.md',
    'GEMINI.md',
    '.agents/skills/poteto-mode/SKILL.md',
    '.claude/skills/graphify',
    '.agents/commands/git-sync.md',
    '.github/prompts/git-sync.prompt.md',
    '.github/PULL_REQUEST_TEMPLATE.md',
    '.cursor/rules/style.mdc',
    'specs/README.md',
    'docs/POWER_OF_10.md',
    'docs/SELF_SERVICE_READINESS.md',
    'docs/NEW_GUIDE.md',
    'docs/notes.txt',
    'docs/competitor-ui-catalog/README.md',
    'docs/social-review/round-seventeen/tile.png',
    'libs/games-shared-ts/docs/ADDING_A_GAME.md',
    'libs/games-shared-ts/docs/screenshot.png',
    'pkgs/ui-root-client-ts/README.md',
    'pkgs/ui-root-harness-ts/storybook/introduction.mdx',
    'pkgs/a/NOTES.txt',
    'pkgs/a/DESIGN.rst',
    'pkgs/a/SPEC.adoc',
  ])
    expect(forbiddenPath(path), path).toBe(true);

  for (const path of [
    'README.md',
    'CONTRIBUTING.md',
    'SECURITY.md',
    'THIRD_PARTY_NOTICES.md',
    '.github/workflows/issue-solver-codex.md',
    '.github/workflows/issue-solver-claude.md',
    '.github/workflows/issue-solver-gemini.md',
    '.github/workflows/issue-solver-grok.md',
    'LICENSE',
    'libs/sokoban-shared-ts/src/catalog/boxoban-levels-license.txt',
    'pkgs/ui-root-client-ts/src/social-sign-in-button/license.txt',
    'pkgs/observability-root-shared-ts/configs/production-error-alert.txt',
    'pkgs/sync-engine-harness-ts/api-reports/shared.txt',
    'apps/product-ts/legacy-private-imports.txt',
    'docs/competitor-ui-catalog/screenshots.json',
    'docs/competitor-ui-catalog/barricade-clip.png',
    'docs/competitor-ui-catalog/chess-com-chessboard-animations.mov',
    'pkgs/a/src/index.ts',
    'specs/runtime/open.feature',
  ])
    expect(forbiddenPath(path), path).toBe(false);
});

test('allowed root markdown files obey strict byte budgets', () => {
  expect(
    byteBudgetErrors(
      new Map([['README.md', ALLOWED_MARKDOWN_BYTES['README.md'] ?? 0]])
    )
  ).toEqual([]);
  expect(byteBudgetErrors(new Map([['README.md', 4096]]))).toEqual([
    'unstructured text exceeds budget: README.md is 4096 bytes (max 2048)',
  ]);
});

test('the skills lock stays empty and errors combine cleanly', () => {
  expect(skillsLockErrors('{"version":2,"skills":{}}')).toEqual([]);
  expect(skillsLockErrors('')).toEqual(['skills-lock.json is missing']);
  expect(skillsLockErrors('{"version":2,"skills":{"ast-grep":{}}}')).toEqual([
    'skills-lock.json lists 1 skills',
  ]);
  expect(agentTextErrors(['pkgs/a/src/index.ts'], '{"skills":{}}')).toEqual([]);
  expect(
    agentTextErrors(['AGENTS.md', 'pkgs/a/README.md'], '{"skills":{}}')
  ).toEqual([
    'unstructured text is forbidden: AGENTS.md',
    'unstructured text is forbidden: pkgs/a/README.md',
  ]);
});
