locals {
  dispatch_ready = nonsensitive(var.alert_dispatch_token != null)
  irm_api_url    = "https://oncall-prod-us-central-0.grafana.net/oncall"
  envs           = var.envs
  routing_ready = alltrue([
    for value in [var.alerting.irm_responder] :
    value != null && try(trimspace(value) != "", false)
  ])
}

resource "grafana_cloud_access_policy" "synthetic_monitoring" {
  region = var.grafana.region
  name   = "${var.project}-synthetic-monitoring"
  scopes = ["metrics:write", "logs:write", "traces:write", "stacks:read"]

  realm {
    type       = "stack"
    identifier = module.trace_stack.id
  }
}

resource "grafana_cloud_access_policy_token" "synthetic_monitoring" {
  region           = var.grafana.region
  access_policy_id = grafana_cloud_access_policy.synthetic_monitoring.policy_id
  name             = "${var.project}-synthetic-monitoring-token-${formatdate("YYYYMMDDhhmmss", plantimestamp())}"

  lifecycle {
    ignore_changes = [name]
  }
}

resource "grafana_synthetic_monitoring_installation" "this" {
  stack_id              = module.trace_stack.id
  metrics_publisher_key = grafana_cloud_access_policy_token.synthetic_monitoring.token
}

provider "grafana" {
  alias           = "synthetic_monitoring"
  sm_access_token = grafana_synthetic_monitoring_installation.this.sm_access_token
  sm_url          = grafana_synthetic_monitoring_installation.this.stack_sm_api_url
}

module "synthetic_monitoring" {
  depends_on   = [grafana_synthetic_monitoring_installation.this]
  source       = "../../modules/synthetic-monitoring"
  environments = local.envs
  probes       = var.alerting.probes
  brand_name   = var.brand_name
  providers = {
    grafana = grafana.synthetic_monitoring
  }
}

resource "grafana_cloud_access_policy" "alerting_management" {
  region = var.grafana.region
  name   = "${var.project}-alerting-management"
  scopes = ["stacks:read", "stack-service-accounts:write"]
  realm {
    type       = "stack"
    identifier = module.trace_stack.id
  }
}

resource "grafana_cloud_access_policy_token" "alerting_management" {
  region           = var.grafana.region
  access_policy_id = grafana_cloud_access_policy.alerting_management.policy_id
  name             = "${var.project}-alerting-management-token-${formatdate("YYYYMMDDhhmmss", plantimestamp())}"

  lifecycle {
    ignore_changes = [name]
  }
}

provider "grafana" {
  alias                     = "alerting_management"
  cloud_access_policy_token = grafana_cloud_access_policy_token.alerting_management.token
}

resource "grafana_cloud_stack_service_account" "alerting" {
  count = local.routing_ready ? 1 : 0

  provider   = grafana.alerting_management
  stack_slug = var.grafana.stack_slug
  name       = "${var.project}-alerting"
  role       = "Editor"
}

resource "grafana_cloud_stack_service_account_token" "alerting" {
  count = local.routing_ready ? 1 : 0

  provider           = grafana.alerting_management
  stack_slug         = var.grafana.stack_slug
  name               = "${var.project}-alerting-${formatdate("YYYYMMDDhhmmss", plantimestamp())}"
  service_account_id = grafana_cloud_stack_service_account.alerting[0].id

  lifecycle {
    ignore_changes = [name]
  }
}

provider "grafana" {
  alias      = "alerting"
  url        = module.trace_stack.url
  auth       = local.routing_ready ? grafana_cloud_stack_service_account_token.alerting_provisioner[0].key : "routing-not-configured"
  oncall_url = local.irm_api_url
}

module "alert_routing" {
  depends_on = [grafana_cloud_stack_service_account_token.alerting_provisioner]
  count      = local.routing_ready ? 1 : 0
  source     = "../../modules/alert-routing"
  brand_name = var.brand_name
  dispatch = local.dispatch_ready ? {
    repository = "${var.github.owner}/${var.github.repo}"
    token      = var.alert_dispatch_token
  } : null
  providers = {
    grafana = grafana.alerting
  }
}
