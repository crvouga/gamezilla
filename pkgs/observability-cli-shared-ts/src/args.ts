export type ObsArgs = {
  readonly command: string;
  readonly operands: readonly string[];
  readonly flags: Readonly<Record<string, string | true>>;
};

export function parseArgs(argv: readonly string[]): ObsArgs {
  const command = argv[0] ?? 'help';
  const operands: string[] = [];
  const flags: Record<string, string | true> = {};
  let openFlag: string | undefined;
  for (const arg of argv.slice(1)) {
    const isFlag = arg.startsWith('--');
    if (openFlag !== undefined && !isFlag) {
      flags[openFlag] = arg;
      openFlag = undefined;
    } else if (!isFlag) {
      operands.push(arg);
    } else {
      if (openFlag !== undefined) flags[openFlag] = true;
      openFlag = arg.slice(2);
    }
  }
  if (openFlag !== undefined) flags[openFlag] = true;
  return { command, operands, flags };
}

export function stringFlag(args: ObsArgs, key: string): string | undefined {
  const value = args.flags[key];
  return typeof value === 'string' ? value : undefined;
}
