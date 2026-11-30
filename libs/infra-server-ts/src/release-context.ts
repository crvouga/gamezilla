/** Refuses direct application releases outside the main-only Release workflow. */
export function requireReleaseWorkflow(
  environment: Readonly<Record<string, string | undefined>>
): void {
  const repository = environment['GITHUB_REPOSITORY'];
  const expected = `${repository}/.github/workflows/deploy.yml@refs/heads/main`;
  if (
    !repository ||
    environment['GITHUB_ACTIONS'] !== 'true' ||
    environment['GITHUB_REF'] !== 'refs/heads/main' ||
    environment['GITHUB_WORKFLOW_REF'] !== expected ||
    !['push', 'workflow_dispatch'].includes(
      environment['GITHUB_EVENT_NAME'] ?? ''
    )
  ) {
    throw new Error(
      'Application releases and rollbacks must use the Release workflow on main. Run bun deploy or dispatch deploy.yml with rollback=true.'
    );
  }
}
