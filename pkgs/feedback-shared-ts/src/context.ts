import type { DiagnosticProvider } from './types';

const providers = new Set<DiagnosticProvider>();
const traces: string[] = [];

export function registerFeedbackContext(
  provider: DiagnosticProvider
): () => void {
  providers.add(provider);
  return () => {
    providers.delete(provider);
  };
}

export function feedbackContextProviders(): readonly DiagnosticProvider[] {
  return [...providers, { name: 'recent-traces', collect: () => [...traces] }];
}

export function recordFeedbackTrace(traceId: string): void {
  if (!/^[a-f0-9]{32}$/.test(traceId) || traces.at(-1) === traceId) return;
  traces.push(traceId);
  if (traces.length > 20) traces.shift();
}

export type FeedbackCredentials = () => Readonly<Record<string, string>>;

const credentials = new Set<FeedbackCredentials>();

export function registerFeedbackCredentials(
  provider: FeedbackCredentials
): () => void {
  credentials.add(provider);
  return () => {
    credentials.delete(provider);
  };
}

export function feedbackCredentials(): Readonly<Record<string, string>> {
  const latest = [...credentials].at(-1);
  try {
    return latest?.() ?? {};
  } catch {
    return {};
  }
}
