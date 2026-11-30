# Grafana Cloud is retired: telemetry and health checks moved to Cloudflare
# (README.md, "Infrastructure"). OpenTofu forgets what it managed there and
# deletes nothing; the owner deletes the Grafana Cloud stack in its console.
# `tofu.ts` applies these forgets in a plan without refresh, because an
# archived or deleted stack cannot answer one.
#
# Every forgotten object keeps its provider configuration until it has left
# state, so these providers stay, with placeholder values: forgetting calls
# no Grafana API.

provider "grafana" {
  alias                     = "stack_management"
  cloud_access_policy_token = "retired"
}

provider "grafana" {
  alias = "views"
  url   = "https://grafana.invalid"
  auth  = "retired"
}

# This environment's ingest and query policies and tokens, the views' account
# and token, and its dashboards and alert rules.
removed {
  from = module.observability
  lifecycle {
    destroy = false
  }
}

removed {
  from = module.observability_views
  lifecycle {
    destroy = false
  }
}

removed {
  from = grafana_cloud_stack_service_account.views
  lifecycle {
    destroy = false
  }
}

removed {
  from = grafana_cloud_stack_service_account_token.views
  lifecycle {
    destroy = false
  }
}

removed {
  from = grafana_cloud_stack_service_account_token.observability
  lifecycle {
    destroy = false
  }
}

removed {
  from = grafana_cloud_stack_service_account.observability
  lifecycle {
    destroy = false
  }
}

# The secrets holding Grafana's ingest and query addresses and tokens. The
# deployed Worker still reads the OBSERVABILITY_* ones, so their values stay
# in the secret store: OpenTofu moves them out of the secrets module (a
# `removed` block cannot name one `for_each` instance) and forgets them.

moved {
  from = module.secrets.infisical_secret.managed["OBSERVABILITY_COLLECTOR_URL"]
  to   = infisical_secret.retired_grafana["OBSERVABILITY_COLLECTOR_URL"]
}

moved {
  from = module.secrets.terraform_data.version["OBSERVABILITY_COLLECTOR_URL"]
  to   = terraform_data.retired_grafana_version["OBSERVABILITY_COLLECTOR_URL"]
}

moved {
  from = module.secrets.infisical_secret.managed["OBSERVABILITY_LOGS_URL"]
  to   = infisical_secret.retired_grafana["OBSERVABILITY_LOGS_URL"]
}

moved {
  from = module.secrets.terraform_data.version["OBSERVABILITY_LOGS_URL"]
  to   = terraform_data.retired_grafana_version["OBSERVABILITY_LOGS_URL"]
}

moved {
  from = module.secrets.infisical_secret.managed["OBSERVABILITY_METRICS_URL"]
  to   = infisical_secret.retired_grafana["OBSERVABILITY_METRICS_URL"]
}

moved {
  from = module.secrets.terraform_data.version["OBSERVABILITY_METRICS_URL"]
  to   = terraform_data.retired_grafana_version["OBSERVABILITY_METRICS_URL"]
}

moved {
  from = module.secrets.infisical_secret.managed["OBSERVABILITY_COLLECTOR_USER"]
  to   = infisical_secret.retired_grafana["OBSERVABILITY_COLLECTOR_USER"]
}

moved {
  from = module.secrets.terraform_data.version["OBSERVABILITY_COLLECTOR_USER"]
  to   = terraform_data.retired_grafana_version["OBSERVABILITY_COLLECTOR_USER"]
}

moved {
  from = module.secrets.infisical_secret.managed["OBSERVABILITY_COLLECTOR_TOKEN"]
  to   = infisical_secret.retired_grafana["OBSERVABILITY_COLLECTOR_TOKEN"]
}

moved {
  from = module.secrets.terraform_data.version["OBSERVABILITY_COLLECTOR_TOKEN"]
  to   = terraform_data.retired_grafana_version["OBSERVABILITY_COLLECTOR_TOKEN"]
}

moved {
  from = module.secrets.infisical_secret.managed["OBS_TEMPO_URL"]
  to   = infisical_secret.retired_grafana["OBS_TEMPO_URL"]
}

moved {
  from = module.secrets.terraform_data.version["OBS_TEMPO_URL"]
  to   = terraform_data.retired_grafana_version["OBS_TEMPO_URL"]
}

moved {
  from = module.secrets.infisical_secret.managed["OBS_TEMPO_USER"]
  to   = infisical_secret.retired_grafana["OBS_TEMPO_USER"]
}

moved {
  from = module.secrets.terraform_data.version["OBS_TEMPO_USER"]
  to   = terraform_data.retired_grafana_version["OBS_TEMPO_USER"]
}

moved {
  from = module.secrets.infisical_secret.managed["OBS_TEMPO_TOKEN"]
  to   = infisical_secret.retired_grafana["OBS_TEMPO_TOKEN"]
}

moved {
  from = module.secrets.terraform_data.version["OBS_TEMPO_TOKEN"]
  to   = terraform_data.retired_grafana_version["OBS_TEMPO_TOKEN"]
}

moved {
  from = module.secrets.infisical_secret.managed["OBS_LOKI_URL"]
  to   = infisical_secret.retired_grafana["OBS_LOKI_URL"]
}

moved {
  from = module.secrets.terraform_data.version["OBS_LOKI_URL"]
  to   = terraform_data.retired_grafana_version["OBS_LOKI_URL"]
}

moved {
  from = module.secrets.infisical_secret.managed["OBS_LOKI_USER"]
  to   = infisical_secret.retired_grafana["OBS_LOKI_USER"]
}

moved {
  from = module.secrets.terraform_data.version["OBS_LOKI_USER"]
  to   = terraform_data.retired_grafana_version["OBS_LOKI_USER"]
}

moved {
  from = module.secrets.infisical_secret.managed["OBS_PROMETHEUS_URL"]
  to   = infisical_secret.retired_grafana["OBS_PROMETHEUS_URL"]
}

moved {
  from = module.secrets.terraform_data.version["OBS_PROMETHEUS_URL"]
  to   = terraform_data.retired_grafana_version["OBS_PROMETHEUS_URL"]
}

moved {
  from = module.secrets.infisical_secret.managed["OBS_PROMETHEUS_USER"]
  to   = infisical_secret.retired_grafana["OBS_PROMETHEUS_USER"]
}

moved {
  from = module.secrets.terraform_data.version["OBS_PROMETHEUS_USER"]
  to   = terraform_data.retired_grafana_version["OBS_PROMETHEUS_USER"]
}

removed {
  from = infisical_secret.retired_grafana
  lifecycle {
    destroy = false
  }
}

removed {
  from = terraform_data.retired_grafana_version
  lifecycle {
    destroy = false
  }
}
