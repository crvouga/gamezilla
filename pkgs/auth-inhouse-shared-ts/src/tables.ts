import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';

export const idpUsers = defineTable({
  domain: 'idp',
  name: 'idp_users',
  columns: {
    email: 'text',
    name: 'text',
    image: 'text',
  },
  indexes: ['email'],
});

export const idpAccounts = defineTable({
  domain: 'idp',
  name: 'idp_accounts',
  columns: {
    user_id: 'text',
    provider: 'text',
    provider_user_id: 'text',
    access_token: 'text',
    refresh_token: 'text',
    email: 'text',
    email_verified: 'boolean',
    is_private_email: 'boolean',
    email_forwarding: 'boolean',
    name: 'text',
    picture: 'text',
    last_sign_in_at: 'timestamp',
  },
  indexes: ['user_id', 'email'],
  uniqueIndexes: [['provider', 'provider_user_id']],
});

export const idpSessions = defineTable({
  domain: 'idp',
  name: 'idp_sessions',
  columns: {
    user_id: 'text',
    token_hash: 'text',
    expires_at: 'timestamp',
  },
  indexes: ['user_id'],
  uniqueIndexes: ['token_hash'],
});

export const idpOauthStates = defineTable({
  domain: 'idp',
  name: 'idp_oauth_states',
  columns: {
    provider: 'text',
    state: 'text',
    code_verifier: 'text',
    callback_url: 'text',
    exchange_code_hash: 'text',
    expires_at: 'timestamp',
    user_id: 'text',
    intent: 'text',
    nonce: 'text',
    link_user_id: 'text',
    pending_link_id: 'text',
  },
  indexes: ['user_id'],
  uniqueIndexes: ['state', 'exchange_code_hash'],
});

export const idpLinkTickets = defineTable({
  domain: 'idp',
  name: 'idp_link_tickets',
  columns: {
    token_hash: 'text',
    user_id: 'text',
    expires_at: 'timestamp',
    session_token_hash: 'text',
  },
  indexes: ['user_id'],
  uniqueIndexes: ['token_hash'],
});

export const idpPendingLinks = defineTable({
  domain: 'idp',
  name: 'idp_pending_links',
  columns: {
    token_hash: 'text',
    target_user_id: 'text',
    provider: 'text',
    provider_user_id: 'text',
    identity: 'json',
    expires_at: 'timestamp',
  },
  uniqueIndexes: ['token_hash'],
});

export const idpProviderEvents = defineTable({
  domain: 'idp',
  name: 'idp_provider_events',
  columns: {
    provider: 'text',
    jti: 'text',
    type: 'text',
    provider_user_id: 'text',
  },
  uniqueIndexes: [['provider', 'jti']],
});

export const idpEmailLinks = defineTable({
  domain: 'idp',
  name: 'idp_email_links',
  columns: {
    token_hash: 'text',
    email: 'text',
    pending_link_id: 'text',
    expires_at: 'timestamp',
    consumed_at: 'timestamp',
  },
  indexes: ['email'],
  uniqueIndexes: ['token_hash'],
});

export const idpEmailLinkAttempts = defineTable({
  domain: 'idp',
  name: 'idp_email_link_attempts',
  columns: { window_started_at: 'timestamp', attempts: 'integer' },
});

export const IDP_TABLES = [
  idpEmailLinks,
  idpEmailLinkAttempts,
  idpUsers,
  idpAccounts,
  idpSessions,
  idpOauthStates,
  idpLinkTickets,
  idpPendingLinks,
  idpProviderEvents,
] as const;

export const idpSchema = registerTables(IDP_TABLES);
