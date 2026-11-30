/** OpenTofu/HashiCorp built-in resource kinds. */

import type { Kind } from './infra-kind-helpers';

export const OTHER_KINDS: Readonly<Record<string, Kind>> = {
  terraform_remote_state: {
    title: 'Encrypted stack outputs',
    logo: 'opentofu',
    category: 'Plumbing',
  },
  terraform_data: {
    title: 'Plan-time value holder',
    logo: 'opentofu',
    category: 'Plumbing',
  },
  random_password: {
    title: 'Generated secret',
    logo: 'hashicorp',
    category: 'Secrets',
  },
  archive_file: {
    title: 'Packaged source',
    logo: 'hashicorp',
    category: 'Plumbing',
  },
  http: {
    title: 'HTTP lookup',
    logo: 'hashicorp',
    category: 'Plumbing',
  },
};
