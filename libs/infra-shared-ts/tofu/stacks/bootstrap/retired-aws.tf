# AWS is retired: live updates run on the Worker's own pub/sub hub, and no
# stack declares an AWS resource any more. OpenTofu forgets the GitHub
# Actions OIDC provider and the deploy and health roles it managed there and
# deletes nothing, so no AWS login is needed. They stay in the AWS account,
# unused, until the owner deletes them or closes the account in its console.
# `tofu.ts` applies these forgets in a plan without refresh.
#
# Every forgotten object keeps its provider configuration until it has left
# state, so this provider stays, with placeholder values: forgetting calls no
# AWS API.

provider "aws" {
  region                      = "us-east-1"
  access_key                  = "retired"
  secret_key                  = "retired"
  skip_credentials_validation = true
  skip_requesting_account_id  = true
  skip_metadata_api_check     = true
  skip_region_validation      = true
}

removed {
  from = module.aws_ci
  lifecycle {
    destroy = false
  }
}

# The Actions variables that published the role ARNs, and the switch that
# waited on the read-only role, are out of the repository module's
# variables: a person's bootstrap apply deletes them. They are not retired
# here. Infra's Repository policy job applies this file in a GitHub-only
# graph, and moving one out of `module.repository.github_actions_variable.this`
# would target that resource, whose configuration depends on the Infisical
# CI identity.
