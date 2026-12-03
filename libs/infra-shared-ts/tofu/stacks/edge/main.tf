data "cloudflare_zone" "this" {
  filter = {
    name    = var.cloudflare.zone_name
    account = { id = var.cloudflare.account_id }
  }
}

module "edge" {
  source     = "../../modules/edge"
  account_id = var.cloudflare.account_id
  zone_id    = data.cloudflare_zone.this.zone_id
  domains = merge(
    {
      api  = { hostname = var.hosts.api, service = var.worker.name }
      web  = { hostname = var.hosts.web, service = var.worker.name }
      apex = { hostname = var.hosts.apex, service = var.worker.name }
    },
    var.hosts.auth == null ? {} : {
      auth = { hostname = var.hosts.auth, service = var.worker.name }
    },
  )
}

import {
  for_each = var.imports.edge.custom_domains
  to       = module.edge.cloudflare_workers_custom_domain.this[each.key]
  id       = each.value
}
