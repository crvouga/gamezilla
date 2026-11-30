export type PubsubEmqxSecretValidateInput = {
  readonly secretValue: string;
};

export type PubsubEmqxSecretDef = {
  readonly name: string;
  readonly hint: string;
  readonly optional?: boolean;
  readonly pushToApiWorker?: boolean;
  validate(input: PubsubEmqxSecretValidateInput): Promise<void>;
};

function requireNonEmpty(value: string, label: string): void {
  if (value.trim().length === 0) {
    throw new Error(`${label} must be non-empty`);
  }
}

async function validateEmqxWssUrl(
  input: PubsubEmqxSecretValidateInput
): Promise<void> {
  const v = input.secretValue.trim();
  if (v.length === 0) return;
  if (!v.startsWith('wss://') && !v.startsWith('ws://')) {
    throw new Error('EMQX_WSS_URL must start with wss:// or ws://');
  }
}

async function validateNonEmpty(
  name: string,
  input: PubsubEmqxSecretValidateInput
): Promise<void> {
  if (input.secretValue.trim().length === 0) return;
  requireNonEmpty(input.secretValue, name);
}

/**
 * The retired broker's secrets. Nothing reads them: live updates run on the
 * Worker's pub/sub hub, whose address the API derives from its own. OpenTofu
 * writes them until the AWS pub/sub stack is destroyed, so the registry
 * still lists them.
 */
export const pubsubEmqxSecretDefs: readonly PubsubEmqxSecretDef[] = [
  {
    name: 'EMQX_WSS_URL',
    hint: 'wss://<broker host>/mqtt — the API Worker materializes it into synced client_config',
    optional: true,
    validate: validateEmqxWssUrl,
  },
  {
    name: 'EMQX_JWT_SECRET',
    hint: 'HMAC secret for client MQTT tokens. The IoT authorizer verifies it; local EMQX does too.',
    optional: true,
    validate: (i) => validateNonEmpty('EMQX_JWT_SECRET', i),
  },
];
