import { z } from 'zod';

export type PlanJson = {
  readonly resource_changes?: readonly {
    readonly address: string;
    readonly mode: 'managed' | 'data';
    readonly type: string;
    readonly change: { readonly actions: readonly string[] };
    readonly action_reason?: string;
  }[];
  readonly variables?: Record<string, { readonly value: unknown }>;
  readonly restore_drill?: true;
};

export type ConftestRunner = (input: {
  readonly args: readonly string[];
  readonly stdin: string;
}) => {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
};

export type PolicyVerdict = {
  readonly allowed: boolean;
  readonly denials: readonly string[];
};

const ConftestResults = z.array(
  z.looseObject({
    failures: z.array(z.looseObject({ msg: z.string() })).nullish(),
  })
);

export function evaluatePlanPolicy(
  plan: PlanJson,
  policyDir: string,
  run: ConftestRunner
): PolicyVerdict {
  const result = run({
    args: [
      'test',
      '--policy',
      policyDir,
      '--namespace',
      'main',
      '--output',
      'json',
      '-',
    ],
    stdin: JSON.stringify(plan),
  });
  let parsed: z.infer<typeof ConftestResults>;
  try {
    parsed = ConftestResults.parse(JSON.parse(result.stdout));
  } catch {
    throw new Error(
      `conftest produced no verdict (exit ${String(result.status)}): ${result.stderr}`
    );
  }
  const denials = parsed.flatMap((r) => (r.failures ?? []).map((f) => f.msg));
  if (denials.length === 0 && result.status !== 0) {
    throw new Error(
      `conftest exited ${String(result.status)} without a denial: ${result.stderr}`
    );
  }
  return { allowed: denials.length === 0, denials };
}
