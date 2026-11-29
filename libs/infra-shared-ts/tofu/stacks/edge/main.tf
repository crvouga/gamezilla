# Public hostnames onto the Workers `wrangler deploy` just shipped. Runs after
# the Worker deploys (`@libs/infra#apply:edge`) because a custom domain needs
# its script to exist.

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
    # The OAuth callback Google calls (`/api/auth/callback/<provider>`),
    # served by the product Worker. Cloudflare refuses to attach a hostname
    # another Worker holds (409), so an env that takes it over imports the
    # existing domain (`imports.edge.custom_domains`); the plan then replaces
    # it, because `service` cannot change in place.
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
