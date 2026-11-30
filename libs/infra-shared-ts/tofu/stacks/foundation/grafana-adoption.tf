# Adopting the access policies Grafana kept when OpenTofu forgot them (#1249
# retired Grafana Cloud, #1284 dropped the forgets; both were reverted). Each
# policy is looked up by name with the stack's own credential and imported.
# Inert unless the env file sets `imports.foundation.grafana_access_policies`;
# delete that entry once every policy is in state.
#
# Their tokens cannot be imported: Grafana never returns a token's secret
# again. OpenTofu mints new ones (modules/observability), and the derived
# OBSERVABILITY_* / OBS_* secrets take their values. The old tokens stay
# valid in Grafana until someone deletes them there, so a Worker still
# holding one keeps exporting until its next release.
#
# The views account and views are adopted by the release wrapper's restore
# passes (observability-views.tf), which read this management token once it
# is in state (`libs/infra-shared-ts/src/grafana-restore.ts`).

locals {
  kept_policy_names = var.imports.foundation.grafana_access_policies ? {
    write      = module.names.traces_write_policy
    read       = module.names.traces_read_policy
    management = "${module.names.traces_write_policy}-management"
  } : {}
  kept_policy_ids = {
    for key, found in data.grafana_cloud_access_policies.kept :
    key => [for policy in found.access_policies : policy.id if policy.name == local.kept_policy_names[key]]
  }
}

data "grafana_cloud_access_policies" "kept" {
  for_each      = local.kept_policy_names
  name_filter   = each.value
  region_filter = var.grafana.region
}

import {
  for_each = toset(try(local.kept_policy_ids["write"], []))
  to       = module.observability.grafana_cloud_access_policy.write
  id       = "${var.grafana.region}:${each.value}"
}

import {
  for_each = toset(try(local.kept_policy_ids["read"], []))
  to       = module.observability.grafana_cloud_access_policy.read
  id       = "${var.grafana.region}:${each.value}"
}

import {
  for_each = toset(try(local.kept_policy_ids["management"], []))
  to       = module.observability.grafana_cloud_access_policy.management
  id       = "${var.grafana.region}:${each.value}"
}
