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
  alias           = "synthetic_monitoring"
  sm_access_token = "retired"
  sm_url          = "https://grafana.invalid"
}

provider "grafana" {
  alias                     = "alerting_management"
  cloud_access_policy_token = "retired"
}

provider "grafana" {
  alias = "alerting"
  url   = "https://grafana.invalid"
  auth  = "retired"
}

# The stack itself, its Synthetic Monitoring tenant and checks.
removed {
  from = module.trace_stack
  lifecycle {
    destroy = false
  }
}

removed {
  from = grafana_cloud_access_policy.synthetic_monitoring
  lifecycle {
    destroy = false
  }
}

removed {
  from = grafana_cloud_access_policy_token.synthetic_monitoring
  lifecycle {
    destroy = false
  }
}

removed {
  from = grafana_synthetic_monitoring_installation.this
  lifecycle {
    destroy = false
  }
}

removed {
  from = module.synthetic_monitoring
  lifecycle {
    destroy = false
  }
}

# Alert routing: the IRM integrations, contact point and notification policy,
# and the accounts that provisioned them.
removed {
  from = grafana_cloud_access_policy.alerting_management
  lifecycle {
    destroy = false
  }
}

removed {
  from = grafana_cloud_access_policy_token.alerting_management
  lifecycle {
    destroy = false
  }
}

removed {
  from = grafana_cloud_stack_service_account.alerting
  lifecycle {
    destroy = false
  }
}

removed {
  from = grafana_cloud_stack_service_account_token.alerting
  lifecycle {
    destroy = false
  }
}

removed {
  from = grafana_cloud_stack_service_account.alerting_provisioner
  lifecycle {
    destroy = false
  }
}

removed {
  from = grafana_cloud_stack_service_account_token.alerting_provisioner
  lifecycle {
    destroy = false
  }
}

removed {
  from = module.alert_routing
  lifecycle {
    destroy = false
  }
}

# The CI webhook only delivered workflow results into IRM: delete it, so
# GitHub stops sending them to a retired address.
removed {
  from = github_repository_webhook.ci_alerts
  lifecycle {
    destroy = true
  }
}
