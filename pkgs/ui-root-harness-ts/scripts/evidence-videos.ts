import type { Page } from '@playwright/test';
import type { Viewport } from './evidence-shots';

export type EvidenceVideo = {
  readonly name: string;
  readonly story: string;
  readonly viewport: Viewport;
  readonly play: (page: Page, env: { readonly base: string }) => Promise<void>;
};

/** Filled in once the stories they drive exist. */
export const EVIDENCE_VIDEOS: readonly EvidenceVideo[] = [];
