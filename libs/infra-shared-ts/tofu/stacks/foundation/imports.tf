import {
  for_each = var.suffix == "production" ? toset([
    "API_URL",
    "HYPERDRIVE_ID",
    "OBSERVABILITY_COLLECTOR_URL",
    "OBSERVABILITY_COLLECTOR_USER",
    "OBSERVABILITY_LOGS_URL",
    "OBSERVABILITY_METRICS_URL",
    "OBS_LOKI_URL",
    "OBS_LOKI_USER",
    "OBS_PROMETHEUS_URL",
    "OBS_PROMETHEUS_USER",
    "OBS_TEMPO_URL",
    "OBS_TEMPO_USER",
    "S3_BUCKET",
    "S3_ENDPOINT",
    "S3_REGION",
    "VITE_API_URL",
  ]) : toset([])
  to = module.secrets.github_actions_environment_variable.managed[each.key]
  id = "${var.github.repo}:${var.suffix}:${each.key}"
}

import {
  for_each = var.imports.foundation.r2_bucket == null ? toset([]) : toset([var.imports.foundation.r2_bucket])
  to       = module.object_store.cloudflare_r2_bucket.objects
  id       = each.value
}

import {
  for_each = var.protection == "production" ? toset([module.names.database]) : toset([])
  to       = module.database.planetscale_postgres_branch.production[0]
  id = jsonencode({
    organization = var.planetscale.organization
    database     = each.value
    id           = "main"
  })
}

removed {
  from = module.database.planetscale_neki_branch.production
  lifecycle {
    destroy = false
  }
}

removed {
  from = module.database.planetscale_neki_branch.standard
  lifecycle {
    destroy = false
  }
}

removed {
  from = module.database.planetscale_neki_role.migrate
  lifecycle {
    destroy = false
  }
}

removed {
  from = module.database.planetscale_neki_role.app
  lifecycle {
    destroy = false
  }
}

removed {
  from = module.database.planetscale_neki_role.obs_read
  lifecycle {
    destroy = false
  }
}
