export function configuredCommandInput(
  args: readonly string[],
  environmentMode: string | undefined,
  preparedMode?: string | undefined
): {
  readonly mode: 'fixture' | 'configured';
  readonly command: string[];
  readonly prepareIdentity: boolean;
} {
  const command = [...args];
  const fixture = skipLeadingFlag(command, '--fixture');
  const isolated = skipLeadingFlag(command, '--isolated');
  skipLeadingFlag(command, '--');
  if (command.length === 0) throw new Error('secrets-run: missing command');
  const mode = resolveMode(fixture, environmentMode);
  if (isolated && mode !== 'fixture')
    throw new Error('Isolated preparation requires fixture mode');
  return {
    mode,
    command,
    prepareIdentity: !isolated && preparedMode !== mode,
  };
}

function skipLeadingFlag(command: string[], flag: string): boolean {
  if (command[0] !== flag) return false;
  command.shift();
  return true;
}

function resolveMode(
  fixture: boolean,
  environmentMode: string | undefined
): 'fixture' | 'configured' {
  const mode = fixture ? 'fixture' : (environmentMode ?? 'configured');
  if (mode !== 'fixture' && mode !== 'configured')
    throw new Error('PRODUCT_IDENTITY_MODE must be fixture or configured');
  return mode;
}
