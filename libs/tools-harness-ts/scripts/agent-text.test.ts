import { expect, test } from 'bun:test';
import {
  ALLOWED_MARKDOWN_BYTES,
  agentTextErrors,
  byteBudgetErrors,
  danglingDocReferenceErrors,
  forbiddenPath,
  inlineInstructionErrors,
  skillsLockErrors,
} from './agent-text';

const FORBIDDEN_SAMPLE_PATHS = [
  'AGENTS.md',
  'AGENTS',
  'CLAUDE',
  'GEMINI',
  'COPILOT',
  '.windsurf/rules/AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  '.agents/skills/poteto-mode/SKILL.md',
  '.agents/anything.json',
  '.claude/skills/graphify',
  '.claude/settings.json',
  '.agents/commands/git-sync.md',
  '.codex/skills/x/SKILL.md',
  '.codex/prompts/review.md',
  '.serena/memories/a.yml',
  '.github/prompts/git-sync.prompt.md',
  '.github/instructions/a.md',
  '.github/PULL_REQUEST_TEMPLATE.md',
  '.cursor/rules/style.mdc',
  '.cursorrules',
  '.windsurfrules',
  '.clinerules',
  '.clinerules/AGENTS.md',
  'skills-lock.json',
  'specs/README.md',
  'docs/POWER_OF_10.md',
  'docs/SELF_SERVICE_READINESS.md',
  'docs/NEW_GUIDE.md',
  'docs/notes.txt',
  'docs/competitor-ui-catalog/README.md',
  'docs/social-review/round-seventeen/tile.png',
  'libs/games-shared-ts/docs/ADDING_A_GAME.md',
  'libs/games-shared-ts/docs/screenshot.png',
  'pkgs/observability-root-shared-ts/configs/production-error-alert.txt',
  'pkgs/ui-root-client-ts/README.md',
  'pkgs/ui-root-harness-ts/storybook/introduction.mdx',
  'pkgs/a/NOTES.txt',
  'pkgs/a/DESIGN.rst',
  'pkgs/a/SPEC.adoc',
] as const;

const ALLOWED_SAMPLE_PATHS = [
  'README.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'THIRD_PARTY_NOTICES.md',
  'LICENSE',
  '.codex/config.toml',
  '.serena/project.yml',
  '.gemini/settings.json',
  'opencode.json',
  'libs/sokoban-shared-ts/src/catalog/boxoban-levels-license.txt',
  'pkgs/ui-root-client-ts/src/social-sign-in-button/license.txt',
  'pkgs/sync-engine-harness-ts/api-reports/shared.txt',
  'apps/product-ts/legacy-private-imports.txt',
  'docs/competitor-ui-catalog/screenshots.json',
  'docs/competitor-ui-catalog/barricade-clip.png',
  'docs/competitor-ui-catalog/chess-com-chessboard-animations.mov',
  'pkgs/a/src/index.ts',
  'specs/runtime/open.feature',
] as const;

test('unstructured text, docs, skills and instruction files are forbidden by default', () => {
  for (const path of FORBIDDEN_SAMPLE_PATHS)
    expect(forbiddenPath(path), path).toBe(true);
  for (const path of ALLOWED_SAMPLE_PATHS)
    expect(forbiddenPath(path), path).toBe(false);
});

test('allowed root markdown files obey strict byte budgets', () => {
  expect(ALLOWED_MARKDOWN_BYTES['README.md']).toBe(512);
  expect(
    byteBudgetErrors(
      new Map([['README.md', ALLOWED_MARKDOWN_BYTES['README.md'] ?? 0]])
    )
  ).toEqual([]);
  expect(byteBudgetErrors(new Map([['README.md', 513]]))).toEqual([
    'unstructured text exceeds budget: README.md is 513 bytes (max 512)',
  ]);
});

test('the skills lock stays empty and errors combine cleanly', () => {
  expect(skillsLockErrors('{"version":2,"skills":{}}')).toEqual([]);
  expect(skillsLockErrors('')).toEqual([]);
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

test('inline harness config instruction fields are rejected', () => {
  expect(
    inlineInstructionErrors(
      new Map([
        ['.codex/config.toml', '[mcp_servers.serena]\ncommand = "mise"\n'],
        [
          '.serena/project.yml',
          'project_name: "product"\ninitial_prompt: ""\n',
        ],
        ['opencode.json', '{"mcp":{},"instructions":[]}'],
        ['.gemini/settings.json', '{"mcpServers":{}}'],
      ])
    )
  ).toEqual([]);

  expect(
    inlineInstructionErrors(
      new Map([
        [
          '.codex/config.toml',
          'developer_instructions = "always do X"\nmodel_instructions_file = "AGENTS.md"\nproject_doc_fallback_filenames = ["CUSTOM.md"]\n',
        ],
        ['.serena/project.yml', 'initial_prompt: "Read docs"\n'],
        ['opencode.json', '{"instructions":["AGENTS.md"]}'],
        [
          '.gemini/settings.json',
          '{"contextFileName":"GEMINI.md","context":{"fileName":"GEMINI.md"}}',
        ],
      ])
    )
  ).toEqual([
    'harness config .codex/config.toml must not set inline instruction field "developer_instructions"',
    'harness config .codex/config.toml must not set inline instruction field "model_instructions_file"',
    'harness config .codex/config.toml must not set inline instruction field "project_doc_fallback_filenames"',
    'harness config .serena/project.yml must not set inline instruction field "initial_prompt"',
    'harness config opencode.json must not set inline instruction field "instructions"',
    'harness config .gemini/settings.json must not set inline instruction field "contextFileName"',
    'harness config .gemini/settings.json must not set inline instruction field "context"',
  ]);

  expect(
    inlineInstructionErrors(new Map([['opencode.json', '{invalid']]))
  ).toHaveLength(1);
});

test('dangling references to removed docs are detected in non-test sources', () => {
  expect(
    danglingDocReferenceErrors([
      { path: 'libs/a/src/a.ts', text: "const x = 'docs/STEPS_CATALOG.md';" },
      { path: 'libs/a/src/b.ts', text: "const x = 'README.md';" },
      { path: 'libs/a/tests/a.test.ts', text: "const x = 'docs/POLYGLOT.md';" },
      {
        path: 'libs/tools-harness-ts/goal/known-bugs/example.json',
        text: '{"note": "docs/CI_REQUIREMENTS.md"}',
      },
      {
        path: 'libs/tools-harness-ts/scripts/verify-spec-ownership.ts',
        text: "const x = 'specs/README.md';",
      },
      { path: 'specs/product.machine.json', text: '"specs/README.md"' },
    ])
  ).toEqual([]);

  expect(
    danglingDocReferenceErrors([
      {
        path: 'libs/a/src/a.ts',
        text: [
          'docs/DETERMINISM.md',
          'pkgs/sync-engine-server-ts/README.md',
          'libs/foo/docs/BAR.md',
          'specs/README.md',
          'formal/README.md',
          'README.md#laptop',
          'AGENTS.md',
          'See README.md.',
        ].join('\n'),
      },
    ])
  ).toEqual([
    'libs/a/src/a.ts:1: dangling reference to removed doc "docs/DETERMINISM.md"',
    'libs/a/src/a.ts:2: dangling reference to removed doc "pkgs/sync-engine-server-ts/README.md"',
    'libs/a/src/a.ts:3: dangling reference to removed doc "libs/foo/docs/BAR.md"',
    'libs/a/src/a.ts:4: dangling reference to removed doc "specs/README.md"',
    'libs/a/src/a.ts:5: dangling reference to removed doc "formal/README.md"',
    'libs/a/src/a.ts:6: dangling reference to removed doc "README.md#laptop"',
    'libs/a/src/a.ts:7: dangling reference to removed doc "AGENTS.md"',
    'libs/a/src/a.ts:8: dangling reference to removed doc "See README.md"',
  ]);
});
