export type InfisicalProject = {
  readonly workspaceId: string;
  readonly domain: string;
  readonly env: string;
};

type AuthEnvironment = Readonly<Record<string, string | undefined>>;

const PROFILE_NAME_MAX = 64;

function shortHash(text: string): string {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text))
    hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, '0');
}

export function infisicalProjectProfile(
  project: Pick<InfisicalProject, 'workspaceId' | 'domain'>,
  env: AuthEnvironment
): string {
  const override = env['SECRETS_PROFILE']?.trim();
  if (override) return override;
  const origin = new URL(project.domain).origin;
  const readable = `project-${shortHash(origin)}-${project.workspaceId}`;
  if (readable.length <= PROFILE_NAME_MAX) return readable;
  return `project-${shortHash(`${origin}\n${project.workspaceId}`)}`;
}

export function infisicalProjectArgs(
  project: InfisicalProject,
  env: AuthEnvironment
): string[] {
  const token = [
    'SECRETS_TOKEN',
    'INFISICAL_TOKEN',
    'INFISICAL_ACCESS_TOKEN',
  ].some((key) => Boolean(env[key]?.trim()));
  return [
    '--projectId',
    project.workspaceId,
    '--env',
    project.env,
    '--domain',
    project.domain,
    ...(token ? [] : ['--profile', infisicalProjectProfile(project, env)]),
  ];
}

export function infisicalProjectEnv(
  env: AuthEnvironment
): Record<string, string | undefined> {
  const child: Record<string, string | undefined> = {
    ...env,
    INFISICAL_DISABLE_MIGRATION_NOTICE: '1',
  };
  delete child['INFISICAL_PROFILE'];
  delete child['INFISICAL_ORG'];
  return child;
}
