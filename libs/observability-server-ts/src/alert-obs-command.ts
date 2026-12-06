export function alertObsCommand(
  args: readonly string[],
  inherited: Readonly<Record<string, string | undefined>>
): {
  readonly entry: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string | undefined>>;
} {
  const index = args.indexOf('--env');
  const environment = index < 0 ? undefined : args[index + 1];
  const env = { ...inherited, NO_COLOR: '1' };
  if (environment && environment === inherited['SECRETS_ENV']) {
    return {
      entry: 'pkgs/observability-cli-server-ts/src/cli-io.ts',
      args: [...args.slice(0, index), ...args.slice(index + 2)],
      env: { ...env, OBS_DEPLOYMENT_ENVIRONMENT: environment },
    };
  }
  return { entry: 'libs/secrets-server-ts/scripts/obs.ts', args, env };
}
