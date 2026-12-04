import type { Grandfathered, Limits, Policy } from './cache-hygiene';
import {
  asNumber,
  asRecord,
  asRecordOf,
  asString,
  asStringArray,
  requiredField,
} from './json-checks';

function limitsOf(value: unknown): Limits {
  const limits = asRecord(value, 'limits');
  const cohesion = asRecord(limits['cohesion'], 'limits.cohesion');
  const growth = asRecord(limits['growth'], 'limits.growth');
  return {
    hubBlast: requiredField(limits, 'hubBlast', asNumber, 'limits'),
    largeHubBlast: requiredField(limits, 'largeHubBlast', asNumber, 'limits'),
    maxFilesAtHub: requiredField(limits, 'maxFilesAtHub', asNumber, 'limits'),
    maxFilesAtLargeHub: requiredField(
      limits,
      'maxFilesAtLargeHub',
      asNumber,
      'limits'
    ),
    cohesion: {
      minFiles: requiredField(
        cohesion,
        'minFiles',
        asNumber,
        'limits.cohesion'
      ),
      minLight: requiredField(
        cohesion,
        'minLight',
        asNumber,
        'limits.cohesion'
      ),
      lightShare: requiredField(
        cohesion,
        'lightShare',
        asNumber,
        'limits.cohesion'
      ),
      lightReach: requiredField(
        cohesion,
        'lightReach',
        asNumber,
        'limits.cohesion'
      ),
    },
    growth: {
      share: requiredField(growth, 'share', asNumber, 'limits.growth'),
      packages: requiredField(growth, 'packages', asNumber, 'limits.growth'),
    },
  };
}

function grandfatheredFilesOf(
  value: unknown,
  what: string
): Grandfathered<'files'> {
  const entry = asRecord(value, what);
  return {
    reason: requiredField(entry, 'reason', asString, what),
    files: requiredField(entry, 'files', asNumber, what),
  };
}

function grandfatheredLightOf(
  value: unknown,
  what: string
): Grandfathered<'light'> {
  const entry = asRecord(value, what);
  return {
    reason: requiredField(entry, 'reason', asString, what),
    light: requiredField(entry, 'light', asNumber, what),
  };
}

function broadInputOf(
  value: unknown,
  what: string
): { readonly patterns: number; readonly reason: string } {
  const entry = asRecord(value, what);
  return {
    patterns: requiredField(entry, 'patterns', asNumber, what),
    reason: requiredField(entry, 'reason', asString, what),
  };
}

const numberRecord = asRecordOf(asNumber);

export function parsePolicy(value: unknown): Policy {
  const policy = asRecord(value, 'cache-hygiene policy');
  const grandfathered = asRecord(policy['grandfathered'], 'grandfathered');
  return {
    limits: limitsOf(policy['limits']),
    hubs: numberRecord(policy['hubs'], 'hubs'),
    grandfathered: {
      size: asRecordOf(grandfatheredFilesOf)(
        grandfathered['size'],
        'grandfathered.size'
      ),
      cohesion: asRecordOf(grandfatheredLightOf)(
        grandfathered['cohesion'],
        'grandfathered.cohesion'
      ),
    },
    broadInputs: asRecordOf(broadInputOf)(policy['broadInputs'], 'broadInputs'),
    globalDependencies: asStringArray(
      policy['globalDependencies'],
      'globalDependencies'
    ),
    globalEnv: asStringArray(policy['globalEnv'], 'globalEnv'),
  };
}
