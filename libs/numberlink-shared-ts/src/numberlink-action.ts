import { z } from 'zod';
import type { NumberlinkAction } from './numberlink-types';

const actionSchema = z
  .object({
    pairId: z.string().min(1).max(64),
    cells: z
      .array(z.object({ x: z.number().int(), y: z.number().int() }).strict())
      .max(400),
  })
  .strict();

export function parseNumberlinkAction(text: string): NumberlinkAction | null {
  try {
    const parsed = actionSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
