# Backend, state encryption and provider pins for the restore drill stack.
#
# Same R2 bucket and encryption as every other stack, one state object per
# environment. The state is empty between drills: Infra's restore drill job
# applies this stack, checks the copy, and destroys it again.

terraform {
  required_version = "~> 1.12"

  required_providers {
    # 1.12 is the first release with `planetscale_postgres_branch_backups`.
    planetscale = { source = "planetscale/planetscale", version = "~> 1.12" }
  }

  backend "s3" {
    bucket       = var.state.bucket
    key          = "restore-drill/${var.env}.tfstate"
    region       = "auto"
    use_lockfile = true
    endpoints = {
      s3 = "https://${var.state.account_id}.r2.cloudflarestorage.com"
    }
    use_path_style              = true
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_metadata_api_check     = true
    skip_s3_checksum            = true
  }

  encryption {
    key_provider "pbkdf2" "state" {
      passphrase = var.state_passphrase
    }
    method "aes_gcm" "state" {
      keys = key_provider.pbkdf2.state
    }
    state {
      method   = method.aes_gcm.state
      enforced = true
    }
    plan {
      method   = method.aes_gcm.state
      enforced = true
    }
  }
}

# PLANETSCALE_SERVICE_TOKEN_ID and PLANETSCALE_SERVICE_TOKEN arrive from
# `secrets-run` (see ../infra-server-ts/scripts/tofu.ts). The token needs
# `restore_production_branch_backup` access to restore production's backup.
provider "planetscale" {}
