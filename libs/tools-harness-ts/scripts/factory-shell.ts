// @io-wall-ok process environment
export type CommandResult = {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
};

export type CommandOptions = {
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly input?: string;
};

export type Runner = (
  command: string,
  args: readonly string[],
  options?: CommandOptions
) => Promise<CommandResult>;

export const spawnRunner: Runner = async (command, args, options = {}) => {
  const child = Bun.spawn([command, ...args], {
    ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
    env: { ...process.env, ...options.env },
    stdin:
      options.input === undefined
        ? 'ignore'
        : new TextEncoder().encode(options.input),
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, status] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { status, stdout, stderr };
};

export function tail(text: string, limit: number): string {
  return text.length <= limit
    ? text
    : `…(truncated ${String(text.length - limit)} chars)\n${text.slice(-limit)}`;
}

export class CommandError extends Error {
  readonly result: CommandResult;

  constructor(what: string, result: CommandResult) {
    super(
      `${what} failed with exit ${String(result.status)}: ${tail(result.stderr.trim() || result.stdout.trim(), 2000)}`
    );
    this.name = 'CommandError';
    this.result = result;
  }
}

export async function runChecked(
  run: Runner,
  command: string,
  args: readonly string[],
  options?: CommandOptions
): Promise<string> {
  const result = await run(command, args, options);
  if (result.status !== 0)
    throw new CommandError(`${command} ${args.join(' ')}`, result);
  return result.stdout;
}
