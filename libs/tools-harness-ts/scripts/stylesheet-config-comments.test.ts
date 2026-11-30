import { expect, test } from 'bun:test';
import { stylesheetConfigViolations } from './stylesheet-config-comments';

test('CSS comment tokens are rejected inside a declaration or selector', () => {
  const css =
    'a/* remove */b { content: "/* literal */"; margin: calc(1px /* remove */ + 2px); background: url(/x/*y); }';
  expect(stylesheetConfigViolations('theme.css', css)).toHaveLength(2);
});

test('YAML scalar values retain hashes and shell script content', () => {
  const yaml = [
    '# heading',
    'label: "# literal"',
    'tag: value#tag',
    'script: | # comment',
    '  # shell text',
    'flow: { a: 1, # comment',
    '  b: 2 }',
  ].join('\n');
  expect(
    stylesheetConfigViolations('config.yml', yaml).map(
      (issue) => issue.split(':')[1]
    )
  ).toEqual(['1', '4', '6']);
});

test('action versions belong to pinned action references and zizmor reads scoped directives', () => {
  const yaml = [
    '- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
    '- uses: actions/checkout@main # v7.0.1',
    'shell: ci-budget-shell {0} # zizmor: ignore[misfeature]',
    'run: example # zizmor: ignore[github-env] -- optional prose',
  ].join('\n');
  expect(
    stylesheetConfigViolations('.github/workflows/verify.yml', yaml)
  ).toHaveLength(2);
  expect(stylesheetConfigViolations('config.yml', yaml)).toHaveLength(4);
});

test('only workflow and job permission entries that zizmor audits carry a justification', () => {
  const yaml = [
    'permissions:',
    '  contents: read # redundant',
    '  actions: read # read workflow deadlines',
    'jobs:',
    '  verify:',
    '    permissions: &access',
    '      id-token: write # authenticate the job',
    '      contents: none # the reporter never checks out code',
    '    env:',
    '      permissions:',
    '        actions: read # unrelated',
    '  other:',
    '    permissions: *access # unrelated',
  ].join('\n');
  expect(
    stylesheetConfigViolations('.github/workflows/test.yml', yaml).map(
      (issue) => issue.split(':')[1]
    )
  ).toEqual(['2', '11', '13']);
  expect(
    stylesheetConfigViolations('.github/actions/test/action.yml', yaml)
  ).toHaveLength(6);
});
