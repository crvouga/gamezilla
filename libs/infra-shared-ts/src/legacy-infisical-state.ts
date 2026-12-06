import {
  type Stack,
  stackDir,
  type Target,
  type TofuPaths,
  varFileArgs,
} from './tofu-command';

const legacyAddresses: Partial<Record<Stack, readonly string[]>> = {
  bootstrap: [
    'infisical_project_environment.shared',
    'infisical_project_environment.this',
    'infisical_secret.state_access',
    'infisical_secret.state_shared',
    'module.ci_identity',
    'terraform_data.state_shared_version',
  ],
  fleet: [
    'data.infisical_secrets.shared_data',
    'infisical_project_environment.this',
    'infisical_secret_import.shared',
    'infisical_secret.shared_data',
    'terraform_data.shared_data_version',
  ],
  foundation: [
    'module.secrets.data.infisical_secrets.current',
    'module.secrets.infisical_secret.managed',
    'module.secrets.terraform_data.version',
  ],
};

export function legacyInfisicalStateArgs(
  paths: TofuPaths,
  target: Target,
  operation: 'preview' | 'apply'
): readonly string[] | null {
  const addresses = legacyAddresses[target.stack];
  if (addresses === undefined) return null;
  const backup = `${paths.cacheDir}/${target.stack}-${target.env ?? 'global'}-infisical.tfstate.backup`;
  return [
    `-chdir=${stackDir(paths, target.stack)}`,
    'state',
    'rm',
    '-no-color',
    ...(operation === 'apply'
      ? ['-lock-timeout=30s', `-backup=${backup}`]
      : ['-dry-run', '-lock=false']),
    ...varFileArgs(paths, target),
    ...addresses,
  ];
}
