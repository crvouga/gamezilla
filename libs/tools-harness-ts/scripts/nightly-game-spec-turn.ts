// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { requireRecord } from './checked-json';

const GAME_SPEC = /^@libs\/games-harness-ts#test:spec:(\d+)$/;
export const GAME_SPEC_NIGHTS = 4;

export function nightlyGameSpecTurn(createdAt: string) {
  const day = Math.floor(Date.parse(createdAt) / 86_400_000);
  if (!Number.isSafeInteger(day) || day < 0)
    throw new Error('Missing or invalid Nightly creation timestamp');
  const turn = day % GAME_SPEC_NIGHTS;
  return {
    turn,
    includes(taskId: string): boolean {
      const part = GAME_SPEC.exec(taskId);
      return !part || Number(part[1]) % GAME_SPEC_NIGHTS === turn;
    },
  };
}

export function gameSpecPlanArgs(
  args: readonly string[],
  root: string,
  createdAt: string | undefined
): readonly string[] {
  if (!createdAt) return args;
  const turn = nightlyGameSpecTurn(createdAt);
  const shared = new Set<string>();
  const files = new Bun.Glob('{apps,libs,pkgs}/*/package.json');
  for (const file of files.scanSync({ cwd: root, absolute: true })) {
    const manifest = requireRecord(
      JSON.parse(readFileSync(file, 'utf8')),
      file
    );
    if (manifest['name'] === '@libs/games-harness-ts') continue;
    for (const script of Object.keys(
      requireRecord(manifest['scripts'] ?? {}, file)
    ))
      shared.add(script);
  }
  return args.filter(
    (arg) => shared.has(arg) || turn.includes('@libs/games-harness-ts#' + arg)
  );
}
