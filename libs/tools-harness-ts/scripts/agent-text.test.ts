import { expect, test } from 'bun:test';
import { agentTextErrors, forbiddenPath, skillsLockErrors } from './agent-text';

test('instruction files, skills and campaign docs are forbidden', () => {
  for (const path of [
    'AGENTS.md',
    '.windsurf/rules/AGENTS.md',
    'CLAUDE.md',
    'GEMINI.md',
    '.agents/skills/poteto-mode/SKILL.md',
    '.claude/skills/graphify',
    '.agents/commands/git-sync.md',
    '.github/prompts/git-sync.prompt.md',
    'docs/SOKOBAN_GOAL.md',
    'docs/GAME_FRAMEWORK_AUDIT_AND_REFACTOR.md',
    'docs/AGENT_ENVIRONMENTS.md',
    'docs/ui-overhaul/HANDOFF.md',
    '.cursor/rules/style.mdc',
    'libs/games-shared-ts/docs/PUZZLE_LAYOUT_SPEC_AUDIT.md',
    'pkgs/chess-board-root-harness-ts/docs/PARITY.md',
    'libs/chess-root-client-ts/docs/POLISH_REPORT.md',
    'libs/quoridor-client-ts/BOARD_REVIEW.md',
  ])
    expect(forbiddenPath(path)).toBe(true);
  for (const path of [
    'README.md',
    'specs/README.md',
    'docs/POWER_OF_10.md',
    'docs/SOURCE_PROTECTION.md',
    'docs/SELF_SERVICE_READINESS.md',
    'libs/games-shared-ts/docs/ADDING_A_GAME.md',
    'pkgs/a/src/index.ts',
  ])
    expect(forbiddenPath(path)).toBe(false);
});

test('the skills lock stays empty', () => {
  expect(skillsLockErrors('{"version":2,"skills":{}}')).toEqual([]);
  expect(skillsLockErrors('')).toEqual(['skills-lock.json is missing']);
  expect(skillsLockErrors('{"version":2,"skills":{"ast-grep":{}}}')).toEqual([
    'skills-lock.json lists 1 skills',
  ]);
  expect(agentTextErrors(['pkgs/a/src/index.ts'], '{"skills":{}}')).toEqual(
    []
  );
  expect(agentTextErrors(['AGENTS.md'], '{"skills":{}}')).toEqual([
    'agent text is forbidden: AGENTS.md',
  ]);
});
