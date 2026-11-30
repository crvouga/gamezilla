terraform {
  required_version = "~> 1.12"

  required_providers {
    cloudflare  = { source = "cloudflare/cloudflare", version = "~> 5.25" }
    grafana     = { source = "grafana/grafana", version = "~> 4.46" }
    planetscale = { source = "planetscale/planetscale", version = "~> 1.11" }
    infisical   = { source = "infisical/infisical", version = "~> 0.19" }
    random      = { source = "hashicorp/random", version = "~> 3.9" }
    http        = { source = "hashicorp/http", version = "~> 3.5" }
  }

  backend "s3" {
    bucket       = var.state.bucket
    key          = "foundation/${var.env}.tfstate"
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

provider "cloudflare" {}

provider "grafana" {}

provider "planetscale" {}

provider "infisical" {
  auth = {
    token = var.infisical_token
  }
}

provider "random" {}
