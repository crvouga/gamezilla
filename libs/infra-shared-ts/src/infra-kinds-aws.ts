/** AWS resource kinds. */

import type { Kind } from './infra-kind-helpers';
import { iam, link, text } from './infra-kind-helpers';

export const AWS_KINDS: Readonly<Record<string, Kind>> = {
  aws_iam_openid_connect_provider: {
    title: 'OIDC identity provider',
    logo: 'aws-iam',
    category: 'Identity & access',
    links: iam('/identity_providers'),
  },
  aws_iam_role: {
    title: 'IAM role',
    logo: 'aws-iam',
    category: 'Identity & access',
    links: (c) => {
      const name = text(c.attrs, 'name');
      return link(
        'IAM role',
        name === null
          ? null
          : `https://console.aws.amazon.com/iam/home#/roles/details/${name}`
      );
    },
  },
  aws_iam_role_policy: {
    title: 'IAM role policy',
    logo: 'aws-iam',
    category: 'Identity & access',
    links: iam('/roles'),
  },
};
