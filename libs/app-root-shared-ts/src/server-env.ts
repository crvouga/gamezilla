import type { FeatureFlagOverrides } from '@libs/app-config-shared-ts/feature-flags';
import type { ModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import type { OpenSqlClient } from '@libs/sub-shared-ts/sync';
import type { AuthProviderModule } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import type { LlmProvider } from '@pkgs/llm-root-shared-ts/llm-provider';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { EventContract } from '@pkgs/observability-root-shared-ts/event-contract';
import type { PendingTelemetryEvent } from '@pkgs/observability-root-shared-ts/event-outbox';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SecretStore } from '@pkgs/secret-store-shared-ts/interface';
import type { TtsProvider } from '@pkgs/tts-root-shared-ts/tts-provider';
import type { DeploymentProtection } from './env';

export type ServerEnv = {
  readonly deliverBusinessEvent?: (input: {
    readonly contract: EventContract;
    readonly event: PendingTelemetryEvent;
    readonly observedAtMs: number;
  }) => Promise<void>;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly createId: () => string;
  readonly random: () => number;
  readonly seed: bigint;
  readonly openSqlClient: OpenSqlClient;
  readonly events: PubSub | null;
  readonly kv: Kv | null;
  readonly blob: ObjectStore;
  readonly billing: MembershipProviders | null;
  readonly tts: TtsProvider | null;
  readonly llm: LlmProvider | null;
  readonly secrets: SecretStore;
  readonly auth: AuthProviderModule;
  readonly moderation: ModerationRules;
  readonly protection: DeploymentProtection;
  readonly adminAccountIds?: readonly string[];
  readonly featureFlags?: FeatureFlagOverrides;
  readonly serverUrl: string | null;
  readonly observabilityCollectorUrl?: string | null;
  readonly observabilityLogsUrl?: string | null;
  readonly observabilityMetricsUrl?: string | null;
  readonly observabilityEnvironment?: string;
  readonly observabilityCollectorToken?: string | null;
  readonly observabilityCollectorUser?: string | null;
  readonly skipDatabaseUrlPolicy: boolean;
  readonly fetch: (
    input: RequestInfo | URL,
    init?: RequestInit
  ) => Promise<Response>;
};
