export type FailedRun = {
  readonly repo: string;
  readonly runId: string;
  readonly server: string;
  readonly secretsEnv: string;
};

export function nextStepsMarkdown(run: FailedRun): string {
  if (run.repo === '' || run.runId === '') return '';
  const lines = [
    '### Next (copy and run)',
    '',
    '```sh',
    '# the failed jobs, with links',
    `gh run view ${run.runId} --repo ${run.repo} --json jobs --jq '.jobs[] | select(.conclusion == "failure") | {name, url}'`,
    "# the failing steps' output",
    `gh run view ${run.runId} --repo ${run.repo} --log-failed | tail -200`,
  ];
  if (run.secretsEnv !== '') {
    lines.push(
      '# screenshots, page HTML and console of each failed critical journey',
      `gh run download ${run.runId} --repo ${run.repo} -p 'critical-journeys-*' -D artifacts`
    );
  }
  lines.push(
    '```',
    '',
    `Playbook: ${run.server}/${run.repo}/blob/main/.agents/skills/ci-workflows-green/SKILL.md`
  );
  return lines.join('\n');
}
